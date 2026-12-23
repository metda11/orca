import { describe, expect, it } from 'vitest'
import { assertAutomationAgentProfile, profileKeepsTerminal } from './automation-agent-profile'
import type { AutomationCreateInput } from '../automation-definition'

const base = { agentId: 'claude' as const, agentProfileId: 'worker' }

describe('assertAutomationAgentProfile', () => {
  it('accepts no profile and a Claude terminal automation with a fresh session', () => {
    expect(() => assertAutomationAgentProfile({ agentId: 'codex' })).not.toThrow()
    expect(() => assertAutomationAgentProfile(base)).not.toThrow()
    expect(() => assertAutomationAgentProfile({ ...base, surface: 'terminal' })).not.toThrow()
  })

  it.each([
    ['an id that could leave the profile folder', { ...base, agentProfileId: '../x' }],
    ['another agent', { ...base, agentId: 'codex' as const }],
    ['the chat surface', { ...base, surface: 'chat' as const }],
    ['session reuse', { ...base, reuseSession: true }]
  ])('refuses %s at save time', (_name, automation) => {
    expect(() => assertAutomationAgentProfile(automation)).toThrow()
  })
})

describe('profileKeepsTerminal', () => {
  const chat = { launchSetupPatch: { surface: 'chat' as const } }

  it('turns the Chat default of a new profile automation into Terminal', () => {
    const input: Pick<AutomationCreateInput, 'agentProfileId' | 'launchSetupPatch'> = {
      agentProfileId: 'worker'
    }
    expect(profileKeepsTerminal(input, { ...input, ...chat }).launchSetupPatch).toEqual({
      surface: 'terminal'
    })
  })

  it('leaves automations without a profile and an unchanged input alone', () => {
    const noProfile = { agentProfileId: null }
    const defaulted = { ...noProfile, ...chat }
    expect(profileKeepsTerminal(noProfile, defaulted)).toBe(defaulted)
    const explicit = { agentProfileId: 'worker', ...chat }
    expect(profileKeepsTerminal(explicit, explicit)).toBe(explicit)
  })
})
