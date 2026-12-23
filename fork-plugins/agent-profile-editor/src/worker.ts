// The plugin's worker: answers the panel and talks to Orca's runtime. Every handler answers with a
// value, never a throw, so the panel can say why something failed.
import type { OrcaWorkerApi } from 'orca/worker'
import type {
  AgentProfileEditorCatalog,
  AgentProfileMcpCopies,
  AgentProfileResetDefaultResult,
  AgentProfileSaveResult,
  ProfileLoadoutUsage,
  ProfileWeightReading
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import type { ProfileRunUsageSlice } from '../../../src/shared/agent-profile/editor/agent-profile-unused-tips'
import {
  profileWeightsTarget,
  type ProfileWeightsTarget
} from '../../../src/shared/agent-profile/editor/agent-profile-weights-target'
import type { EditorFailure } from '../../../src/shared/agent-profile/editor/editor-failure'
import { failureFromRuntimeError } from '../../../src/cli/agent-profile-editor-client/editor-request-error'
import { refuseForeignMcpFolders } from '../../../src/cli/agent-profile-editor-client/editor-save-request'
import {
  isProfileEditorPluginKey,
  PROFILE_EDITOR_PANEL_ID
} from '../../../src/shared/agent-profile/universe/profile-editor-plugin-key'
import type {
  EditorSnapshot,
  McpCopiesAnswer,
  ResetDefaultAnswer,
  SaveAnswer,
  SnapshotAnswer,
  WeightsAnswer
} from './protocol'
import { callRuntime } from '../../../src/cli/agent-profile-editor-client/runtime-rpc'
import {
  createUniverseRequests,
  type UniverseSnapshot
} from '../../../src/cli/agent-profile-editor-client/universe-requests'
import {
  createWorkspaceFingerprints,
  WORKSPACE_FINGERPRINT_KEY
} from '../../../src/cli/agent-profile-editor-client/workspace-fingerprint'

const CATALOG_TIMEOUT_MS = 15_000
const SAVE_TIMEOUT_MS = 15_000
const WEIGHTS_TIMEOUT_MS = 30_000
const USAGE_TIMEOUT_MS = 60_000
const PLUGIN_LIST_TIMEOUT_MS = 15_000
const TAKE_TARGET_TIMEOUT_MS = 5_000
const MCP_COPIES_TIMEOUT_MS = 30_000

type WorkspaceRow = { id: string; name: string; path: string; hostId: string | null }

async function focusedWorkspace(orca: OrcaWorkerApi): Promise<WorkspaceRow | null> {
  try {
    const context = await orca.host.call('workspace.readContext')
    if (!context?.workspaceId) {
      return null
    }
    const { workspaces } = await orca.host.call('workspace.list')
    return workspaces.find((row) => row.id === context.workspaceId) ?? null
  } catch {
    return null
  }
}

/** The inventory lists every skill and command of every plugin; weighing needs a few fields, and the answer has a size limit. */
function slimReading(reading: ProfileWeightReading): ProfileWeightReading {
  return {
    ...reading,
    inventory: {
      workspaceMcpServers: reading.inventory.workspaceMcpServers,
      // Without it the editor offers no workspace server for a copy.
      approvedWorkspaceMcpServers: reading.inventory.approvedWorkspaceMcpServers ?? [],
      accountMcpServers: reading.inventory.accountMcpServers ?? [],
      plugins: reading.inventory.plugins.map(
        ({ id, name, scope, enabled, required, mcpServers }) => ({
          id,
          name,
          scope,
          enabled,
          ...(required ? { required } : {}),
          mcpServers
        })
      )
    }
  }
}

async function readWeights(workspace: WorkspaceRow | null): Promise<WeightsAnswer> {
  const target = profileWeightsTarget(workspace)
  try {
    const reading = await callRuntime<ProfileWeightReading>(
      'claudePlugins.weights',
      target.params,
      WEIGHTS_TIMEOUT_MS
    )
    return { status: 'ready', reading: slimReading(reading), target }
  } catch (error) {
    return { status: 'unavailable', error: failureFromRuntimeError(error), target }
  }
}

/** Which copied MCP servers no longer match their source, compared in main for the weights' folder. */
async function readMcpCopies(target: ProfileWeightsTarget): Promise<McpCopiesAnswer> {
  try {
    const answer = await callRuntime<AgentProfileMcpCopies>(
      'claudePlugins.profileEditorMcpCopies',
      target.params,
      MCP_COPIES_TIMEOUT_MS
    )
    return {
      status: 'ready',
      stale: answer.stale,
      ...(answer.changedKeys ? { changedKeys: answer.changedKeys } : {})
    }
  } catch {
    // An older Orca without the method, or the check failed: the editor works without the marks.
    return { status: 'unavailable' }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const stringsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

const namesOf = (value: unknown): { name: string }[] =>
  Array.isArray(value)
    ? value.flatMap((item) =>
        isRecord(item) && typeof item.name === 'string' ? [{ name: item.name }] : []
      )
    : []

/** Keeps only what the unused-plugin tip reads, so the answer stays far below the 1 MiB limit. */
function sliceRuns(report: unknown): ProfileRunUsageSlice[] {
  const runs = isRecord(report) && Array.isArray(report.runs) ? report.runs : []
  return runs.filter(isRecord).map((run) => ({
    profileId: typeof run.profileId === 'string' ? run.profileId : '',
    ist: isRecord(run.ist) ? { plugins: stringsOf(run.ist.plugins) } : null,
    usage: isRecord(run.usage)
      ? {
          skills: namesOf(run.usage.skills),
          subagents: namesOf(run.usage.subagents),
          mcpServers: stringsOf(run.usage.mcpServers)
        }
      : null
  }))
}

type LoadedSnapshot =
  | { ok: true; snapshot: EditorSnapshot; workspace: WorkspaceRow | null }
  | { ok: false; error: EditorFailure }

/** The catalog is what the editor is for; the weights and the copy check may fail without stopping it. */
async function loadSnapshot(orca: OrcaWorkerApi, withMcpCopies = false): Promise<LoadedSnapshot> {
  const workspace = await focusedWorkspace(orca)
  const [catalog, weights, mcpCopies] = await Promise.all([
    callRuntime<AgentProfileEditorCatalog>(
      'claudePlugins.profileEditorCatalog',
      {},
      CATALOG_TIMEOUT_MS
    ).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error: failureFromRuntimeError(error) })
    ),
    readWeights(workspace),
    withMcpCopies ? readMcpCopies(profileWeightsTarget(workspace)) : null
  ])
  if (!catalog.ok) {
    return { ok: false, error: catalog.error }
  }
  return {
    ok: true,
    snapshot: {
      catalog: catalog.value,
      weights,
      workspaceName: workspace?.name ?? null,
      ...(mcpCopies ? { mcpCopies } : {})
    },
    workspace
  }
}

/** Shows this plugin's editor panel the way `orca plugin open` does; false when Orca could not. */
async function openEditorPanel(): Promise<boolean> {
  const list = await callRuntime<{ pluginKey: string }[]>(
    'plugins.list',
    {},
    PLUGIN_LIST_TIMEOUT_MS
  )
  const key = list.find((entry) => isProfileEditorPluginKey(entry.pluginKey))?.pluginKey
  if (!key) {
    return false
  }
  await callRuntime(
    'plugins.open',
    { pluginKey: key, panelId: PROFILE_EDITOR_PANEL_ID },
    PLUGIN_LIST_TIMEOUT_MS
  )
  return true
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('editor.snapshot', async (): Promise<SnapshotAnswer> => {
    const loaded = await loadSnapshot(orca, true)
    return loaded.ok ? { ok: true, snapshot: loaded.snapshot } : loaded
  })

  orca.panels.handle('editor.weights', async () => readWeights(await focusedWorkspace(orca)))

  orca.panels.handle('editor.usage', async (): Promise<ProfileLoadoutUsage> => {
    try {
      const report = await callRuntime(
        'usage.call',
        { method: 'claudeUsage:getProfileLoadout' },
        USAGE_TIMEOUT_MS
      )
      return { status: 'ready', runs: sliceRuns(report) }
    } catch {
      return { status: 'unavailable' }
    }
  })

  orca.panels.handle('editor.save', async (request): Promise<SaveAnswer> => {
    try {
      // A server picked from a workspace is read from that folder; only open workspaces qualify.
      const refused = await refuseForeignMcpFolders(
        request,
        async () => (await orca.host.call('workspace.list')).workspaces
      )
      if (refused) {
        return { ok: true, result: refused }
      }
      const result = await callRuntime<AgentProfileSaveResult>(
        'claudePlugins.profileEditorSave',
        request,
        SAVE_TIMEOUT_MS
      )
      return { ok: true, result }
    } catch (error) {
      return { ok: false, error: failureFromRuntimeError(error) }
    }
  })

  orca.panels.handle('editor.resetDefault', async ({ id }): Promise<ResetDefaultAnswer> => {
    try {
      const result = await callRuntime<AgentProfileResetDefaultResult>(
        'claudePlugins.profileEditorResetDefault',
        { id },
        SAVE_TIMEOUT_MS
      )
      return { ok: true, result }
    } catch (error) {
      return { ok: false, error: failureFromRuntimeError(error) }
    }
  })
  const universe = createUniverseRequests({
    loadSnapshot: async (): Promise<UniverseSnapshot> => {
      const loaded = await loadSnapshot(orca)
      return loaded.ok
        ? {
            ok: true,
            catalog: loaded.snapshot.catalog,
            weights: loaded.snapshot.weights,
            workspace: loaded.workspace
          }
        : loaded
    },
    focusedWorkspaceId: async () => (await focusedWorkspace(orca))?.id ?? null,
    // The key stays in the plugin's storage and this worker; panels only get fingerprints.
    fingerprintOf: createWorkspaceFingerprints({
      store: {
        get: () => orca.storage.get(WORKSPACE_FINGERPRINT_KEY),
        set: (key) => orca.storage.set(WORKSPACE_FINGERPRINT_KEY, key)
      },
      log: (message) => orca.log(message)
    }),
    callRuntime,
    failureOf: failureFromRuntimeError,
    openEditorPanel,
    announceEditorTarget: (profileId) => orca.panels.post('editor.focusProfile', { profileId }),
    takeHostEditorTarget: async () => {
      const taken = await callRuntime<{ profileId?: unknown }>(
        'claudePlugins.profileEditorTakeTarget',
        {},
        TAKE_TARGET_TIMEOUT_MS
      )
      return typeof taken?.profileId === 'string' ? taken.profileId : null
    }
  })
  orca.panels.handle('universe.read', () => universe.read())
  orca.panels.handle('universe.start', (request) => universe.start(request))
  orca.panels.handle('universe.preflight', (request) => universe.preflight(request))
  orca.panels.handle('universe.openEditor', (request) => universe.openEditor(request))
  orca.panels.handle('editor.takeTarget', () => universe.takeEditorTarget())
}
