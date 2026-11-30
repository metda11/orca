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
import { failureFromRuntimeError } from '../../../src/main/claude/agent-profile/editor-plugin/editor-request-error'
import type { EditorSnapshot, SaveAnswer, SnapshotAnswer, WeightsAnswer } from './protocol'
import { callRuntime } from '../../../src/main/claude/agent-profile/editor-plugin/runtime-rpc'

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

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('editor.snapshot', async (): Promise<SnapshotAnswer> => {
    const workspace = await focusedWorkspace(orca)
    // The catalog is what the editor is for; the weights may fail without stopping it.
    const [catalog, weights] = await Promise.all([
      callRuntime<AgentProfileEditorCatalog>(
        'claudePlugins.profileEditorCatalog',
        {},
        CATALOG_TIMEOUT_MS
      ).then(
        (value) => ({ ok: true as const, value }),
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
}
