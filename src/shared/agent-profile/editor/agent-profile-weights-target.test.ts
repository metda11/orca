import { describe, expect, it } from 'vitest'
import { profileWeightsTarget } from './agent-profile-weights-target'

describe('profileWeightsTarget', () => {
  it('weighs against the workspace folder when it is on this machine', () => {
    expect(profileWeightsTarget({ path: 'C:\\work\\repo', hostId: 'local' })).toEqual({
      params: { cwd: 'C:\\work\\repo' }
    })
    expect(profileWeightsTarget({ path: '/home/me/repo', hostId: null })).toEqual({
      params: { cwd: '/home/me/repo' }
    })
  })

  it('falls back to the account alone for SSH and runtime hosts', () => {
    expect(profileWeightsTarget({ path: '/srv/repo', hostId: 'ssh:box' })).toEqual({
      params: {},
      scope: 'account-only',
      reason: 'ssh'
    })
    expect(profileWeightsTarget({ path: '/srv/repo', hostId: 'runtime:env-1' })).toEqual({
      params: {},
      scope: 'account-only',
      reason: 'runtime'
    })
  })

  it('falls back for WSL workspaces in either spelling', () => {
    for (const path of [
      '\\\\wsl.localhost\\Ubuntu\\home\\me\\repo',
      '//wsl.localhost/Ubuntu/home/me/repo'
    ]) {
      expect(profileWeightsTarget({ path, hostId: 'local' })).toEqual({
        params: {},
        scope: 'account-only',
        reason: 'wsl'
      })
    }
  })

  it('falls back when no workspace is open', () => {
    expect(profileWeightsTarget(null)).toEqual({
      params: {},
      scope: 'account-only',
      reason: 'no-workspace'
    })
  })
})
