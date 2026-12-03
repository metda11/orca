// The map panel's stand-in for a workspace id. Orca stops an idle plugin worker and starts a new one
// on the next request, so a fingerprint must not depend on the worker: it is an HMAC of the id with
// a random key the worker keeps in the plugin's own storage. A new worker reads the same key and
// recognises an open map; another workspace still gets another fingerprint. The worker never posts
// the id or the key to a panel, and no panel reads the plugin storage. For the key that is how this
// plugin is written, not a host boundary: `storage:own` holds for panels too.
import { createHmac, randomBytes } from 'node:crypto'

/** The plugin storage key under which the worker keeps the fingerprint key. */
export const WORKSPACE_FINGERPRINT_KEY = 'workspaceFingerprintKey'

const KEY_PATTERN = /^[0-9a-f]{64}$/
// Separates this use of the key from any later one.
const LABEL = 'agent-profile-editor/workspace-fingerprint/v1\n'
const SHORT_LIVED = 'Workspace fingerprints last only as long as this worker:'
// Long enough for a virus scanner or indexer to let go of the storage file (see loadKey).
const SECOND_LOOK_MS = 200

/** The plugin's own storage, as far as the key needs it. */
export type FingerprintKeyStore = {
  get: () => Promise<unknown>
  set: (key: string) => Promise<void>
}

export type WorkspaceFingerprintDeps = {
  store: FingerprintKeyStore
  /** 32 random bytes as 64 lowercase hex characters. */
  newKey?: () => string
  /** Waits before the second look at the storage; tests pass one that does not wait. */
  pause?: (ms: number) => Promise<void>
  /** Says why fingerprints will not outlast this worker; never gets the key. */
  log?: (message: string) => void
}

const randomKey = (): string => randomBytes(32).toString('hex')
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const storedKey = (value: unknown): string | null =>
  typeof value === 'string' && KEY_PATTERN.test(value) ? value : null

/**
 * Fingerprints that stay the same across worker restarts, as long as the plugin storage holds the
 * key. When the host fails to read or write the storage (a host error; the approval always covers
 * `storage:own`, without it the plugin does not run at all) the worker uses a key of its own:
 * fingerprints then last as long as the worker, as before.
 */
export function createWorkspaceFingerprints(
  deps: WorkspaceFingerprintDeps
): (workspaceId: string) => Promise<string> {
  const newKey = deps.newKey ?? randomKey
  const pause = deps.pause ?? sleep
  let key: Promise<string> | null = null

  async function loadKey(): Promise<string> {
    let stored: string | null
    try {
      stored = storedKey(await deps.store.get())
      // Main answers a storage file it cannot read for the moment (EBUSY, EPERM, ...) like an empty
      // one, not with an error. A new key written over the old one would make every open map look
      // like another workspace, so look once more after a pause before making one. A lock that lasts
      // past the second look and ends just before the write can still replace the key; an open map
      // is then refused once and is right again when it is drawn anew.
      if (stored === null) {
        await pause(SECOND_LOOK_MS)
        stored = storedKey(await deps.store.get())
      }
    } catch {
      deps.log?.(`${SHORT_LIVED} the plugin storage could not be read.`)
      return newKey()
    }
    if (stored !== null) {
      return stored
    }
    const fresh = newKey()
    try {
      // Main refuses to write a storage file it cannot read, so an unreadable old key survives this.
      await deps.store.set(fresh)
    } catch {
      // The next worker makes its own key, and an open map is asked to start again.
      deps.log?.(`${SHORT_LIVED} the plugin storage could not be written.`)
    }
    return fresh
  }

  return async (workspaceId) => {
    key ??= loadKey()
    return createHmac('sha256', Buffer.from(await key, 'hex'))
      .update(LABEL + workspaceId)
      .digest('hex')
      .slice(0, 32)
  }
}
