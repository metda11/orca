import { describe, expect, it, vi } from 'vitest'
import { createWorkspaceFingerprints, type FingerprintKeyStore } from './workspace-fingerprint'

const WORKSPACE_ID = 'identity:wt2:local:/work/secret-folder'
const OTHER_ID = 'identity:wt2:local:/work/elsewhere'

/** The plugin storage: it outlives a worker, unlike everything the worker holds in memory. */
function memoryStore(initial: unknown = null) {
  let value = initial
  const store = {
    get: vi.fn(async () => value),
    set: vi.fn(async (key: string) => {
      value = key
    })
  }
  return { store, stored: () => value }
}

describe('createWorkspaceFingerprints', () => {
  it('gives the same workspace the same fingerprint in a restarted worker', async () => {
    const { store } = memoryStore()
    const before = await createWorkspaceFingerprints({ store })(WORKSPACE_ID)
    const after = await createWorkspaceFingerprints({ store })(WORKSPACE_ID)
    expect(after).toBe(before)
  })

  it('gives another workspace another fingerprint', async () => {
    const fingerprintOf = createWorkspaceFingerprints({ store: memoryStore().store })
    expect(await fingerprintOf(OTHER_ID)).not.toBe(await fingerprintOf(WORKSPACE_ID))
  })

  it('reveals neither the id nor the key, and depends on the key', async () => {
    const { store, stored } = memoryStore()
    const fingerprint = await createWorkspaceFingerprints({ store })(WORKSPACE_ID)
    expect(fingerprint).toMatch(/^[0-9a-f]{32}$/)
    expect(fingerprint).not.toContain('secret-folder')
    expect(stored()).toMatch(/^[0-9a-f]{64}$/)
    // Another installation's key: the same id is not recognisable across keys.
    const elsewhere = await createWorkspaceFingerprints({ store: memoryStore().store })(
      WORKSPACE_ID
    )
    expect(elsewhere).not.toBe(fingerprint)
  })

  it('makes the key once, even when the first requests come together', async () => {
    const { store } = memoryStore()
    const newKey = vi.fn(() => 'a'.repeat(64))
    const fingerprintOf = createWorkspaceFingerprints({ store, newKey })
    await Promise.all([fingerprintOf(WORKSPACE_ID), fingerprintOf(OTHER_ID)])
    await fingerprintOf(WORKSPACE_ID)
    expect(newKey).toHaveBeenCalledTimes(1)
    expect(store.get).toHaveBeenCalledTimes(1)
    expect(store.set).toHaveBeenCalledWith('a'.repeat(64))
  })

  it('keeps a stored key and replaces one that is not a key', async () => {
    const kept = memoryStore('b'.repeat(64))
    await createWorkspaceFingerprints({ store: kept.store })(WORKSPACE_ID)
    expect(kept.store.set).not.toHaveBeenCalled()

    const broken = memoryStore({ not: 'a key' })
    await createWorkspaceFingerprints({ store: broken.store })(WORKSPACE_ID)
    expect(broken.stored()).toMatch(/^[0-9a-f]{64}$/)
  })

  it('still works within one worker when the storage cannot be read or written, and says so', async () => {
    const unreadable: FingerprintKeyStore = {
      get: async () => {
        throw new Error('capability_denied')
      },
      set: async () => {}
    }
    const unwritable: FingerprintKeyStore = {
      get: async () => null,
      set: async () => {
        throw new Error('capability_denied')
      }
    }
    for (const store of [unreadable, unwritable]) {
      const log = vi.fn()
      const fingerprintOf = createWorkspaceFingerprints({ store, log })
      const first = await fingerprintOf(WORKSPACE_ID)
      expect(await fingerprintOf(WORKSPACE_ID)).toBe(first)
      expect(log).toHaveBeenCalledTimes(1)
      expect(log.mock.calls[0][0]).not.toMatch(/[0-9a-f]{64}/)
    }
  })
})
