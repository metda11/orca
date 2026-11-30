/** One start request. `isCurrent` turns false once the workspace changed after the request began. */
export type StartTicket = {
  isCurrent(): boolean
  finish(): void
}

/**
 * Keeps a slow start answer from the old workspace out of the new workspace's state, and allows only
 * one start at a time per workspace. A workspace change drops the running request's right to write its
 * answer and frees the slot, so the new workspace can start straight away.
 */
export type StartGuard = {
  /** Null while a start of the current workspace is still running. */
  begin(): StartTicket | null
  /** Call on a workspace change. */
  reset(): void
}

export function createStartGuard(): StartGuard {
  let epoch = 0
  let runningEpoch: number | null = null
  return {
    begin() {
      if (runningEpoch === epoch) {
        return null
      }
      const mine = epoch
      runningEpoch = mine
      return {
        isCurrent: () => mine === epoch,
        finish() {
          if (runningEpoch === mine) {
            runningEpoch = null
          }
        }
      }
    },
    reset() {
      epoch += 1
    }
  }
}
