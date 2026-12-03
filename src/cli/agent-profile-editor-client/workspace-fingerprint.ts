// The map panel's stand-in for a workspace id. Orca stops an idle plugin worker and starts a new one
// on the next request, so a fingerprint must not depend on the worker: it is an HMAC of the id with
// a random key the worker keeps in the plugin's own storage. A new worker reads the same key and
// recognises an open map; another workspace still gets another fingerprint. Neither the id nor the
// key ever reaches a panel.
import { createHmac, randomBytes } from 'node:crypto'

/** The plugin storage key under which the worker keeps the fingerprint key. */
export const WORKSPACE_FINGERPRINT_KEY = 'workspaceFingerprintKey'

const KEY_PATTERN = /^[0-9a-f]{64}$/
// Separates this use of the key from any later one.
const LABEL = 'agent-profile-editor/workspace-fingerprint/v1\n'
const SHORT_LIVED = 'Workspace fingerprints last only as long as this worker:'

/** The plugin's own storage, as far as the key needs it. */
export type FingerprintKeyStore = {
  get: () => Promise<unknown>
  set: (key: string) => Promise<void>
}

export type WorkspaceFingerprintDeps = {
  store: FingerprintKeyStore
  /** 32 random bytes as 64 lowercase hex characters. */
  newKey?: () => string
  /** Says why fingerprints will not outlast this worker; never gets the key. */
  log?: (message: string) => void
}

const randomKey = (): string => randomBytes(32).toString('hex')

/**
 * Fingerprints that stay the same across worker restarts, as long as the plugin storage holds the
 * key. Without readable or writable storage (an approval without `storage:own`) the worker uses a
 * key of its own: fingerprints then last as long as the worker, as before.
 */
export function createWorkspaceFingerprints(
  deps: WorkspaceFingerprintDeps
): (workspaceId: string) => Promise<string> {
  const newKey = deps.newKey ?? randomKey
  let key: Promise<string> | null = null

  async function loadKey(): Promise<string> {
    let stored: unknown
    try {
      stored = await deps.store.get()
    } catch {
      deps.log?.(`${SHORT_LIVED} the plugin storage could not be read.`)
      return newKey()
    }
    if (typeof stored === 'string' && KEY_PATTERN.test(stored)) {
      return stored
    }
    const fresh = newKey()
    try {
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
