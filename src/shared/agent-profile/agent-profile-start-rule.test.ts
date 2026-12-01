import { describe, expect, it } from 'vitest'
import {
  agentProfileStartState,
  PREFLIGHT_WAIT_MS,
  shouldOfferAgentProfilePicker,
  shouldOfferQuickStartProfilePicker
} from './agent-profile-start-rule'

type Offer = Parameters<typeof shouldOfferAgentProfilePicker>[0]

const ok: Offer = {
  row: { kind: 'cli', agent: 'claude' },
  prompt: undefined,
  disabled: false,
  executionHostIsLocal: true,
  hostIsLocal: true,
  profileRootSet: true
}

describe('shouldOfferAgentProfilePicker', () => {
  it('offers the picker for a plain local Claude terminal start', () => {
    expect(shouldOfferAgentProfilePicker(ok)).toBe(true)
    expect(
      shouldOfferAgentProfilePicker({ ...ok, row: { kind: 'terminal', agent: 'claude' } })
    ).toBe(true)
  })

  const refused: [string, Partial<Offer>][] = [
    ['chat', { row: { kind: 'chat', agent: 'claude' } }],
    ['chat-unavailable', { row: { kind: 'chat-unavailable', agent: 'claude', reason: 'too-old' } }],
    ['codex', { row: { kind: 'cli', agent: 'codex' } }],
    ['prompt', { prompt: 'x' }],
    ['disabled', { disabled: true }],
    ['remote execution host', { executionHostIsLocal: false }],
    ['remote, WSL or web host', { hostIsLocal: false }],
    ['unknown profile folder', { profileRootSet: false }]
  ]
  it.each(refused)('starts as before for %s', (_name, patch) => {
    expect(shouldOfferAgentProfilePicker({ ...ok, ...patch })).toBe(false)
  })
})

describe('shouldOfferQuickStartProfilePicker', () => {
  type Quick = Parameters<typeof shouldOfferQuickStartProfilePicker>[0]
  const quick: Quick = {
    agent: 'claude',
    prefersChat: false,
    askOnQuickStart: true,
    hostIsLocal: true,
    profileRootSet: true
  }

  it('asks on a local Claude quick start that opens a terminal', () => {
    expect(shouldOfferQuickStartProfilePicker(quick)).toBe(true)
  })

  const plain: [string, Partial<Quick>][] = [
    ['another agent', { agent: 'codex' }],
    ['a chat preference', { prefersChat: true }],
    ['the opt-out', { askOnQuickStart: false }],
    ['a remote, WSL or web host', { hostIsLocal: false }],
    ['an unknown profile folder', { profileRootSet: false }]
  ]
  it.each(plain)('starts directly for %s', (_name, patch) => {
    expect(shouldOfferQuickStartProfilePicker({ ...quick, ...patch })).toBe(false)
  })
})

describe('agentProfileStartState', () => {
  const base = {
    selectedId: 'p',
    catalogStatus: 'ready',
    preflight: undefined,
    refusal: null,
    elapsedMs: 0
  } as const

  it('always lets "no profile" start', () => {
    expect(
      agentProfileStartState({
        ...base,
        selectedId: null,
        catalogStatus: 'failed',
        refusal: 'x',
        preflight: { status: 'done', check: { canStart: false } }
      })
    ).toEqual({ canStart: true, reason: null })
  })

  it('waits for the preflight only up to the limit', () => {
    const checking = { status: 'checking' } as const
    expect(agentProfileStartState({ ...base, preflight: checking, elapsedMs: 10 })).toEqual({
      canStart: false,
      reason: 'checking'
    })
    expect(
      agentProfileStartState({ ...base, preflight: checking, elapsedMs: PREFLIGHT_WAIT_MS })
    ).toEqual({ canStart: true, reason: null })
  })

  it('blocks on a failed preflight, a refusal and a catalog that is not ready', () => {
    expect(
      agentProfileStartState({
        ...base,
        preflight: { status: 'done', check: { canStart: false } }
      }).reason
    ).toBe('preflight_failed')
    expect(agentProfileStartState({ ...base, refusal: 'no' }).reason).toBe('refused')
    expect(agentProfileStartState({ ...base, catalogStatus: 'loading' }).reason).toBe('catalog')
  })

  it('lets an unchecked or passed profile start', () => {
    expect(agentProfileStartState({ ...base, preflight: { status: 'unchecked' } }).canStart).toBe(
      true
    )
    expect(
      agentProfileStartState({
        ...base,
        preflight: { status: 'done', check: { canStart: true } }
      }).canStart
    ).toBe(true)
  })
})
