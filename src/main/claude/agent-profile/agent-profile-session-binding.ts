import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { bindProfileRunSession } from '../../claude-usage/loadout/profile-run-registry'

/** The folder the spawn side writes run records to; binding and chip must read the same one. */
export function agentProfileRootDir(): string {
  return getAppEnvironment().getPath('userData')
}

const MAX_SEEN = 500
/** Registry writes per pane and session before the binding gives up on that pair. */
const MAX_BIND_ATTEMPTS = 3
/** Pause before a failed pair is written again; the registry itself already waited ~1.2 s on a lock. */
export const BIND_RETRY_DELAY_MS = 2_000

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
 * needs no folder or time window. Only the first event of a pane and session writes; later ones are
 * skipped. A failed write tries again on its own after a pause, because a run without a turn may send
 * no further event (#164). Every attempt carries the first event's time, so a retry cannot bind the
 * session to a run the pane started later.
 */
export function installProfileRunSessionBinding(
  source: BindingSource,
  userDataDir: string | (() => string)
): () => void {
  const getUserDataDir = typeof userDataDir === 'string' ? () => userDataDir : userDataDir
  const seen = new Set<string>()
  const retryTimers = new Set<ReturnType<typeof setTimeout>>()
  let stopped = false

  const bind = (paneKey: string, sessionId: string, eventAt: number, attempt: number): void => {
    bindProfileRunSession(getUserDataDir(), paneKey, sessionId, eventAt).catch((error: unknown) => {
      console.warn(
        `[agent-profile] session not bound to run (${errorCode(error)}, attempt ${attempt}/${MAX_BIND_ATTEMPTS})`,
        error
      )
      if (stopped || attempt >= MAX_BIND_ATTEMPTS) {
        return
      }
      const timer = setTimeout(() => {
        retryTimers.delete(timer)
        bind(paneKey, sessionId, eventAt, attempt + 1)
      }, BIND_RETRY_DELAY_MS)
      retryTimers.add(timer)
    })
  }

  const unsubscribe = source.subscribeEnrichedStatus((status) => {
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
    }
    seen.add(key)
    bind(status.paneKey, sessionId, status.evidenceObservedAt ?? status.receivedAt, 1)
  })
  return () => {
    stopped = true
    unsubscribe()
    for (const timer of retryTimers) {
      clearTimeout(timer)
    }
    retryTimers.clear()
  }
}
