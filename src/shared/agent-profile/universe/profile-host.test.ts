import { describe, expect, it } from 'vitest'
import { classifyProfileHost } from './profile-host'

describe('classifyProfileHost', () => {
  it('names the host a workspace runs on', () => {
    expect(classifyProfileHost(null)).toBe('none')
    expect(classifyProfileHost({ path: 'C:\\work\\repo', hostId: 'local' })).toBe('local')
    expect(classifyProfileHost({ path: '/home/me/repo', hostId: null })).toBe('local')
    expect(classifyProfileHost({ path: '/srv/repo', hostId: 'ssh:box' })).toBe('ssh')
    expect(classifyProfileHost({ path: '/srv/repo', hostId: 'runtime:env-1' })).toBe('runtime')
  })

  it('recognises WSL paths in every spelling, on a local host', () => {
    for (const path of [
      '\\\\wsl.localhost\\Ubuntu\\home\\me\\repo',
      '\\\\WSL$\\Ubuntu\\home\\me\\repo',
      '//wsl.localhost/Ubuntu/home/me/repo',
      '//WSL.LOCALHOST/Ubuntu/home/me/repo'
    ]) {
      expect(classifyProfileHost({ path, hostId: 'local' })).toBe('wsl')
    }
  })
})
