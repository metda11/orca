// The plugin's worker: answers the panel and talks to Orca's runtime. Every handler answers with a
// value, never a throw, so the panel can say why something failed.
import type { OrcaWorkerApi } from 'orca/worker'
import type {
  AgentProfileEditorCatalog,
  AgentProfileSaveResult,
  ProfileLoadoutUsage,
  ProfileWeightReading
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import type { ProfileRunUsageSlice } from '../../../src/shared/agent-profile/editor/agent-profile-unused-tips'
import { profileWeightsTarget } from '../../../src/shared/agent-profile/editor/agent-profile-weights-target'
import { failureFromRuntimeError } from './editor-request-error'
import type { EditorSnapshot, SaveAnswer, SnapshotAnswer, WeightsAnswer } from './protocol'
import { callRuntime } from './runtime-rpc'

const CATALOG_TIMEOUT_MS = 15_000
const SAVE_TIMEOUT_MS = 15_000
const WEIGHTS_TIMEOUT_MS = 30_000
const USAGE_TIMEOUT_MS = 60_000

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
      plugins: reading.inventory.plugins.map(({ id, name, scope, enabled, mcpServers }) => ({
        id,
        name,
        scope,
        enabled,
        mcpServers
      }))
    }
  }
}

async function readWeights(workspace: WorkspaceRow | null): Promise<WeightsAnswer> {
  const target = profileWeightsTarget(workspace)
  try {
    const reading = (await callRuntime(
      'claudePlugins.weights',
      target.params,
      WEIGHTS_TIMEOUT_MS
    )) as ProfileWeightReading
    return { status: 'ready', reading: slimReading(reading), target }
  } catch (error) {
    return { status: 'unavailable', error: failureFromRuntimeError(error), target }
  }
}

/** Keeps only what the unused-plugin tip reads, so the answer stays far below the 1 MiB limit. */
function sliceRuns(report: unknown): ProfileRunUsageSlice[] {
  const runs = (report as { runs?: unknown[] } | null)?.runs
  if (!Array.isArray(runs)) {
    return []
  }
  return runs.map((raw) => {
    const run = raw as Partial<{
      profileId: string
      ist: { plugins?: string[] } | null
      usage: {
        skills?: { name: string }[]
        subagents?: { name: string }[]
        mcpServers?: string[]
      } | null
    }>
    return {
      profileId: String(run.profileId ?? ''),
      ist: run.ist ? { plugins: run.ist.plugins ?? [] } : null,
      usage: run.usage
        ? {
            skills: (run.usage.skills ?? []).map(({ name }) => ({ name })),
            subagents: (run.usage.subagents ?? []).map(({ name }) => ({ name })),
            mcpServers: run.usage.mcpServers ?? []
          }
        : null
    }
  })
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('editor.snapshot', async (): Promise<SnapshotAnswer> => {
    const workspace = await focusedWorkspace(orca)
    // The catalog is what the editor is for; the weights may fail without stopping it.
    const [catalog, weights] = await Promise.all([
      callRuntime('claudePlugins.profileEditorCatalog', {}, CATALOG_TIMEOUT_MS).then(
        (value) => ({ ok: true as const, value: value as AgentProfileEditorCatalog }),
        (error: unknown) => ({ ok: false as const, error: failureFromRuntimeError(error) })
      ),
      readWeights(workspace)
    ])
    if (!catalog.ok) {
      return { ok: false, error: catalog.error }
    }
    const snapshot: EditorSnapshot = {
      catalog: catalog.value,
      weights,
      workspaceName: workspace?.name ?? null
    }
    return { ok: true, snapshot }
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
      const result = (await callRuntime(
        'claudePlugins.profileEditorSave',
        request,
        SAVE_TIMEOUT_MS
      )) as AgentProfileSaveResult
      return { ok: true, result }
    } catch (error) {
      return { ok: false, error: failureFromRuntimeError(error) }
    }
  })
}
