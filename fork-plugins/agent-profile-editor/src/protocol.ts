// The panel <-> worker contract. The shapes come from src/shared (type-only imports, removed by the
// bundler), so panel, worker and Orca's main process read one definition.
import type {
  AgentProfileEditorCatalog,
  AgentProfileResetDefaultResult,
  AgentProfileSaveRequest,
  AgentProfileSaveResult,
  ProfileLoadoutUsage,
  ProfileWeightReading,
  StaleMcpCopies,
  StaleMcpCopyKeys
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import type { ProfileWeightsTarget } from '../../../src/shared/agent-profile/editor/agent-profile-weights-target'
import type { EditorFailure } from '../../../src/shared/agent-profile/editor/editor-failure'

import type {
  UniverseOpenEditorAnswer,
  UniversePreflightAnswer,
  UniversePreflightRequest,
  UniverseReadAnswer,
  UniverseStartAnswer,
  UniverseStartRequest
} from '../../../src/shared/agent-profile/universe/universe-answers'

export type EditorFailed = { ok: false; error: EditorFailure }

/** The weights are optional: switches and saving work without them, only the numbers go missing. */
export type WeightsAnswer =
  | { status: 'ready'; reading: ProfileWeightReading; target: ProfileWeightsTarget }
  | { status: 'unavailable'; error: EditorFailure; target: ProfileWeightsTarget }

/**
 * Main's check of copied MCP servers against their sources (#120); optional like the weights.
 * `changedKeys` names the keys that differ (#151), absent from an Orca before that.
 */
export type McpCopiesAnswer =
  | { status: 'ready'; stale: StaleMcpCopies; changedKeys?: StaleMcpCopyKeys }
  | { status: 'unavailable' }

export type EditorSnapshot = {
  catalog: AgentProfileEditorCatalog
  weights: WeightsAnswer
  workspaceName: string | null
  /** Absent when not asked (the universe panels) or from an older worker. */
  mcpCopies?: McpCopiesAnswer
}

export type SnapshotAnswer = { ok: true; snapshot: EditorSnapshot } | EditorFailed
export type SaveAnswer = { ok: true; result: AgentProfileSaveResult } | EditorFailed
export type ResetDefaultAnswer = { ok: true; result: AgentProfileResetDefaultResult } | EditorFailed

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'editor.snapshot': {
      input: Record<string, never>
      output: SnapshotAnswer
    }
    'editor.weights': { input: Record<string, never>; output: WeightsAnswer }
    'editor.usage': { input: Record<string, never>; output: ProfileLoadoutUsage }
    'editor.save': {
      input: AgentProfileSaveRequest
      output: SaveAnswer
    }
    /** Puts an outdated or edited default copy back to its template (an edited one is kept as a backup first). */
    'editor.resetDefault': { input: { id: string }; output: ResetDefaultAnswer }
    /** The editor picks up the profile the universe panel asked it to show; handed out once. */
    'editor.takeTarget': { input: Record<string, never>; output: { profileId: string | null } }
    'universe.read': { input: Record<string, never>; output: UniverseReadAnswer }
    'universe.start': { input: UniverseStartRequest; output: UniverseStartAnswer }
    /** What the start would find wrong in the focused workspace; Start stays closed on an error. */
    'universe.preflight': { input: UniversePreflightRequest; output: UniversePreflightAnswer }
    'universe.openEditor': { input: { profileId: string }; output: UniverseOpenEditorAnswer }
  }
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginPanelEvents {
    /** Sent to an open editor panel when the universe panel asked for a profile. */
    'editor.focusProfile': { profileId: string }
  }
}
