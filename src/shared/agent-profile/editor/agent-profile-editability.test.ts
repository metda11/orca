import { describe, expect, it } from 'vitest'
import { agentProfileEditability } from './agent-profile-editability'

describe('agentProfileEditability', () => {
  it('lets only a plain local profile be edited in place', () => {
    expect(agentProfileEditability({ origin: 'local', profile: {} })).toEqual({ kind: 'editable' })
  })

  it('keeps central, default and account-linked profiles to copying', () => {
    expect(agentProfileEditability({ origin: 'central', profile: {} })).toEqual({
      kind: 'copy-only',
      reason: 'central'
    })
    // The catalog reports readOnly:false for default copies; the editor still refuses them.
    expect(agentProfileEditability({ origin: 'default', profile: {} })).toEqual({
      kind: 'copy-only',
      reason: 'default'
    })
    expect(agentProfileEditability({ origin: 'local', profile: { accountId: 'acc-1' } })).toEqual({
      kind: 'copy-only',
      reason: 'account'
    })
  })
})
