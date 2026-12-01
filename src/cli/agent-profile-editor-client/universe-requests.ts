import type { AgentProfileEditorCatalog } from '../../shared/agent-profile/editor/agent-profile-editor-types'
import type { EditorFailure } from '../../shared/agent-profile/editor/editor-failure'
import type {
  UniverseOpenEditorAnswer,
  UniverseReadAnswer,
  UniverseStartAnswer,
  UniverseStartRequest
} from '../../shared/agent-profile/universe/universe-answers'
import type { ProfileStartAnswer } from '../../shared/agent-profile/universe/profile-start-answer'
import {
  buildUniverseView,
  type UniverseWeightsInput
} from '../../shared/agent-profile/universe/universe-view'

const START_TIMEOUT_MS = 90_000

export type UniverseSnapshot =
  | {
      ok: true
      catalog: AgentProfileEditorCatalog
      weights: UniverseWeightsInput
      workspace: { id: string; name: string; path: string; hostId: string | null } | null
    }
  | { ok: false; error: EditorFailure }

/** Everything the requests need from the worker, so they run without Orca or a socket. */
export type UniverseRequestDeps = {
  loadSnapshot: () => Promise<UniverseSnapshot>
  /** The workspace focused right now; null when none is. */
  focusedWorkspaceId: () => Promise<string | null>
  fingerprintOf: (workspaceId: string) => string
  callRuntime: (method: string, params: unknown, timeoutMs: number) => Promise<unknown>
  failureOf: (error: unknown) => EditorFailure
  /** Shows the editor's panel; false when it could not be shown. */
  openEditorPanel: () => Promise<boolean>
  /** Tells an already open editor panel to look at the waiting target. */
  announceEditorTarget: (profileId: string) => void
  /** The target Orca keeps for the start picker's "Edit profiles", taken once; null when none waits. */
  takeHostEditorTarget: () => Promise<string | null>
}

const isStartAnswer = (value: unknown): value is ProfileStartAnswer =>
  typeof value === 'object' &&
  value !== null &&
  'ok' in value &&
  (value.ok === true || (value.ok === false && 'code' in value && 'message' in value))

/**
 * The map panel's requests. The panel never sees a workspace id: it gets a fingerprint, and a
 * start is only passed on when the focused workspace still matches it.
 */
export function createUniverseRequests(deps: UniverseRequestDeps) {
  const starting = new Set<string>()
  let waitingEditorTarget: string | null = null

  return {
    async read(): Promise<UniverseReadAnswer> {
      const snapshot = await deps.loadSnapshot()
      if (!snapshot.ok) {
        return snapshot
      }
      return {
        ok: true,
        view: buildUniverseView({
          catalog: snapshot.catalog,
          weights: snapshot.weights,
          workspace: snapshot.workspace,
          fingerprintOf: deps.fingerprintOf
        })
      }
    },

    async start(request: UniverseStartRequest): Promise<UniverseStartAnswer> {
      if (starting.has(request.profileId)) {
        return {
          ok: false,
          code: 'start_in_progress',
          message: 'This profile is already starting.'
        }
      }
      starting.add(request.profileId)
      try {
        const workspaceId = await deps.focusedWorkspaceId()
        if (workspaceId === null) {
          return {
            ok: false,
            code: 'no_workspace',
            message: 'Open a workspace to start a profile in it.'
          }
        }
        if (deps.fingerprintOf(workspaceId) !== request.fingerprint) {
          return {
            ok: false,
            code: 'workspace_changed',
            message: 'Another workspace is focused now. The map is redrawn for it; start again.'
          }
        }
        try {
          const answer = await deps.callRuntime(
            'claudePlugins.profileStart',
            { workspaceId, profileId: request.profileId, expectedDigest: request.expectedDigest },
            START_TIMEOUT_MS
          )
          if (!isStartAnswer(answer)) {
            return {
              ok: false,
              code: 'runtime_failed',
              message: 'Orca sent an unreadable answer.',
              error: { kind: 'failed' }
            }
          }
          return answer
        } catch (error) {
          return {
            ok: false,
            code: 'runtime_failed',
            message: 'Orca could not start the profile.',
            error: deps.failureOf(error)
          }
        }
      } finally {
        starting.delete(request.profileId)
      }
    },

    async openEditor(request: { profileId: string }): Promise<UniverseOpenEditorAnswer> {
      waitingEditorTarget = request.profileId
      const opened = await deps.openEditorPanel().catch(() => false)
      deps.announceEditorTarget(request.profileId)
      return { ok: true, opened }
    },

    /**
     * The editor asks once when it opens or hears the announcement; a target is handed out once.
     * Orca's waiting target (from the start picker) is always taken, so it cannot surface later;
     * the map's own target wins when both wait.
     */
    async takeEditorTarget(): Promise<{ profileId: string | null }> {
      const own = waitingEditorTarget
      waitingEditorTarget = null
      const host = await deps.takeHostEditorTarget().catch(() => null)
      return { profileId: own ?? host }
    }
  }
}
