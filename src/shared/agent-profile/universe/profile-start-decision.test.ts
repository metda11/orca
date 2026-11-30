import { describe, expect, it } from 'vitest'
import { decideProfileStart } from './profile-start-decision'

const entry = { accountLinked: false }
const ok = { entry, expectedDigest: 'a', currentDigest: 'a', host: 'local' as const }

describe('decideProfileStart', () => {
  it('starts a known, current profile on a local workspace', () => {
    expect(decideProfileStart(ok)).toEqual({ kind: 'start' })
  })

  it('refuses without a workspace, an unknown profile or a profile that changed since it was shown', () => {
    expect(decideProfileStart({ ...ok, host: 'none' })).toEqual({
      kind: 'refuse',
      code: 'no_workspace'
    })
    expect(decideProfileStart({ ...ok, entry: null, currentDigest: null })).toEqual({
      kind: 'refuse',
      code: 'unknown'
    })
    expect(decideProfileStart({ ...ok, currentDigest: 'b' })).toEqual({
      kind: 'refuse',
      code: 'stale'
    })
  })

  it('refuses hosts that cannot read this machine and accounts that cannot start yet', () => {
    for (const host of ['ssh', 'runtime', 'wsl'] as const) {
      expect(decideProfileStart({ ...ok, host })).toEqual({
        kind: 'refuse',
        code: 'host_unsupported'
      })
    }
    expect(decideProfileStart({ ...ok, entry: { accountLinked: true } })).toEqual({
      kind: 'refuse',
      code: 'account_unsupported'
    })
  })

  it('reports the first applicable reason in a fixed order', () => {
    const all = {
      entry: { accountLinked: true },
      expectedDigest: 'a',
      currentDigest: 'b'
    }
    expect(decideProfileStart({ ...all, host: 'none' })).toMatchObject({ code: 'no_workspace' })
    expect(decideProfileStart({ ...all, host: 'ssh' })).toMatchObject({ code: 'stale' })
    expect(decideProfileStart({ ...all, currentDigest: 'a', host: 'ssh' })).toMatchObject({
      code: 'host_unsupported'
    })
  })
})
