import { describe, expect, it } from 'vitest'
import {
  AGENT_PROFILE_SPAWN_ENV,
  agentProfileSpawnEnvOf,
  assertNoUnreadAgentProfileSpawnEnv,
  takeAgentProfileSpawnEnv,
  withAgentProfileSpawnEnv
} from './agent-profile-spawn-carrier'

const K = AGENT_PROFILE_SPAWN_ENV

describe('agent profile spawn carrier', () => {
  it('uses a reserved ORCA_ name that plugins cannot set', () => {
    expect(K).toBe('ORCA_FORK_AGENT_PROFILE_ID')
  })

  it('adds the marker next to the startup env and leaves the input alone', () => {
    const env = { FOO: '1' }
    expect(withAgentProfileSpawnEnv(env, { id: 'p1' })).toEqual({ env: { FOO: '1', [K]: 'p1' } })
    expect(env).toEqual({ FOO: '1' })
    expect(withAgentProfileSpawnEnv(undefined, { id: 'p1' })).toEqual({ env: { [K]: 'p1' } })
  })

  it('adds nothing without a profile, so the spread is a no-op', () => {
    expect(withAgentProfileSpawnEnv({ FOO: '1' }, undefined)).toEqual({})
  })

  it('reads only the marker out of a startup env', () => {
    expect(agentProfileSpawnEnvOf({ FOO: '1', [K]: 'p1' })).toEqual({ [K]: 'p1' })
    expect(agentProfileSpawnEnvOf({ FOO: '1' })).toEqual({})
    expect(agentProfileSpawnEnvOf(undefined)).toEqual({})
    expect(agentProfileSpawnEnvOf({ [K]: '' })).toEqual({ [K]: '' })
  })

  it('takes the marker off a copy and keeps every other key', () => {
    const request = {
      cwd: '/w',
      env: { ORCA_PANE_KEY: 'tab:leaf', ORCA_TAB_ID: 'tab', [K]: 'p1' }
    }
    const taken = takeAgentProfileSpawnEnv(request)
    expect(taken.profileId).toBe('p1')
    expect(taken.request).toEqual({
      cwd: '/w',
      env: { ORCA_PANE_KEY: 'tab:leaf', ORCA_TAB_ID: 'tab' }
    })
    // Why: the IPC args object is shared with whatever retries the spawn.
    expect(request.env[K]).toBe('p1')
    expect(taken.request).not.toBe(request)
  })

  it('recognises the marker by presence, so an empty id is not a plain start', () => {
    const taken = takeAgentProfileSpawnEnv({ env: { [K]: '' } })
    expect(taken.profileId).toBe('')
    expect(taken.request.env).toEqual({})
  })

  it('returns a request without the marker as it is', () => {
    const request = { env: { FOO: '1' } }
    expect(takeAgentProfileSpawnEnv(request)).toEqual({ profileId: undefined, request })
    expect(takeAgentProfileSpawnEnv(request).request).toBe(request)
    const bare = { cwd: '/w' } as { cwd: string; env?: Record<string, string> }
    expect(takeAgentProfileSpawnEnv(bare)).toEqual({ profileId: undefined, request: bare })
  })

  it('trips only when the marker reaches a create unread', () => {
    expect(() => assertNoUnreadAgentProfileSpawnEnv({ [K]: 'p1' })).toThrow(
      'agent_profile_host_unsupported'
    )
    expect(() => assertNoUnreadAgentProfileSpawnEnv({ [K]: '' })).toThrow(
      'agent_profile_host_unsupported'
    )
    expect(() => assertNoUnreadAgentProfileSpawnEnv({ FOO: '1' })).not.toThrow()
    expect(() => assertNoUnreadAgentProfileSpawnEnv(undefined)).not.toThrow()
  })
})
