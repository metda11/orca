import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { bindProfileRunSession } from '../../claude-usage/loadout/profile-run-registry'

/** The folder the spawn side writes run records to; binding and chip must read the same one. */
export function agentProfileRootDir(): string {
  return getAppEnvironment().getPath('userData')
}

const MAX_SEEN = 500
/** Failed registry writes per pane and session before the binding gives up on that pair. */
const MAX_BIND_ATTEMPTS = 3

type BindableStatus = {
  paneKey: string
  providerSession?: { id: string }
  receivedAt: number
  evidenceObservedAt?: number
}

type BindingSource = {
  subscribeEnrichedStatus(listener: (status: BindableStatus) => void): () => void
}

function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown'
}

/**
 * Pins a profile start to the Claude session id its first hook event reports, so usage attribution
 * needs no folder or time window. A pair being written or written once is skipped; a failed write
 * frees the pair, so the session's next event (e.g. Claude's second SessionStart) tries again (#164).
 */
export function installProfileRunSessionBinding(
  source: BindingSource,
  userDataDir: string | (() => string)
): () => void {
  const getUserDataDir = typeof userDataDir === 'string' ? () => userDataDir : userDataDir
  const seen = new Set<string>()
  const failures = new Map<string, number>()
  return source.subscribeEnrichedStatus((status) => {
    const sessionId = status.providerSession?.id
    if (!sessionId) {
      return
    }
    const key = `${status.paneKey}\0${sessionId}`
    if (seen.has(key)) {
      return
    }
    if (seen.size >= MAX_SEEN) {
      seen.clear()
      failures.clear()
    }
    seen.add(key)
    bindProfileRunSession(
      getUserDataDir(),
      status.paneKey,
      sessionId,
      status.evidenceObservedAt ?? status.receivedAt
    ).then(
      () => failures.delete(key),
      (error: unknown) => {
        const attempt = (failures.get(key) ?? 0) + 1
        console.warn(
          `[agent-profile] session not bound to run (${errorCode(error)}, attempt ${attempt}/${MAX_BIND_ATTEMPTS})`,
          error
        )
        if (attempt < MAX_BIND_ATTEMPTS) {
          failures.set(key, attempt)
          seen.delete(key)
        } else {
          failures.delete(key)
        }
      }
    )
  })
}
