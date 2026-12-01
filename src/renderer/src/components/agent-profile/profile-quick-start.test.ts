// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  root: '/profiles' as string | null,
  execution: { isRemote: false } as object,
  hostIsLocal: true,
  ask: vi.fn()
}))

vi.mock('@/store/index', () => ({
  useAppStore: { getState: () => ({ settings: h.settings }) }
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-execution-context', () => ({
  resolveAgentLaunchExecutionContext: () => h.execution
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-tab-profile', () => ({
  agentProfileHostIsLocal: () => h.hostIsLocal
}))
vi.mock('@/lib/agent-session/launch/profile/agent-profile-root', () => ({
  readAgentProfileRoot: () => h.root
}))
vi.mock('./profile-start-choice', () => ({ askForProfileThenStart: h.ask }))

import { agentLaunchStarted, startAgentWithProfileChoice } from './profile-quick-start'
import { writeAskOnQuickStart } from './profile-quick-start-opt-out'

describe('startAgentWithProfileChoice', () => {
  beforeEach(() => {
    h.settings = {}
    h.root = '/profiles'
    h.execution = { isRemote: false }
    h.hostIsLocal = true
    h.ask.mockReset()
    writeAskOnQuickStart(true)
  })
  afterEach(() => writeAskOnQuickStart(true))

  it('asks before a local Claude terminal start and does not launch yet', () => {
    const launch = vi.fn(() => true)
    startAgentWithProfileChoice({ agent: 'claude', worktreeId: 'w', launch, focusesItself: true })
    expect(launch).not.toHaveBeenCalled()
    expect(h.ask).toHaveBeenCalledWith(launch, { worktreeId: 'w', focusesItself: true })
  })

  const direct: [string, () => void, string?][] = [
    ['another agent', () => undefined, 'codex'],
    ['the opt-out', () => writeAskOnQuickStart(false)],
    ['an unknown profile folder', () => (h.root = null)],
    ['a chat preference for Claude', () => (h.settings = { agentDefaultSurface: 'chat' })],
    ['a remote, WSL or web host', () => (h.hostIsLocal = false)],
    ['an unavailable execution host', () => (h.execution = { unavailable: 'x' })]
  ]
  it.each(direct)('starts directly for %s', (_name, arrange, agent = 'claude') => {
    arrange()
    const launch = vi.fn(() => true)
    startAgentWithProfileChoice({ agent: agent as 'claude', worktreeId: 'w', launch })
    expect(launch).toHaveBeenCalledOnce()
    expect(h.ask).not.toHaveBeenCalled()
  })

  it('keeps asking when the per-agent choice is the CLI over a chat default', () => {
    h.settings = { agentDefaultSurface: 'chat', nativeChatProviders: { claude: false } }
    startAgentWithProfileChoice({ agent: 'claude', worktreeId: 'w', launch: () => true })
    expect(h.ask).toHaveBeenCalledOnce()
  })
})

describe('agentLaunchStarted', () => {
  it('counts only an outcome that is neither empty nor refused', () => {
    expect(agentLaunchStarted(null)).toBe(false)
    expect(agentLaunchStarted({ refused: true })).toBe(false)
    expect(agentLaunchStarted({ surface: { kind: 'local-terminal' } })).toBe(true)
  })
})
