import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProjectExecutionRuntimeResolution } from '../../../shared/execution-host/project-execution-runtime'
import { assertAgentProfileHostIsLocal } from './agent-profile-host-check'
import { resolveAgentProfileSpawnRuntime } from './agent-profile-spawn-runtime'

// #122: a window spawn on a Windows path can still run its PTY in WSL; the profile step must see
// the shell main's preflight will pick, not only the path the renderer checked.

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform)
  vi.unstubAllEnvs()
})

function onWindows(): void {
  // Why stubbed: the Windows shell settings only apply on a Windows host; every OS runs this test.
  Object.defineProperty(process, 'platform', { value: 'win32' })
  vi.stubEnv('COMSPEC', 'C:\\Windows\\System32\\cmd.exe')
}

const wslProject: ProjectExecutionRuntimeResolution = {
  status: 'resolved',
  runtime: {
    kind: 'wsl',
    hostPlatform: 'wsl',
    projectId: 'p',
    distro: 'Ubuntu',
    reason: 'global-default',
    cacheKey: 'p:wsl:Ubuntu'
  }
}

const windowsProject: ProjectExecutionRuntimeResolution = {
  status: 'resolved',
  runtime: {
    kind: 'windows-host',
    hostPlatform: 'win32',
    projectId: 'p',
    reason: 'project-override',
    cacheKey: 'p:windows-host'
  }
}

function refuses(
  spawn: Parameters<typeof resolveAgentProfileSpawnRuntime>[0]['spawn'],
  settings?: Parameters<typeof resolveAgentProfileSpawnRuntime>[0]['settings']
): boolean {
  try {
    assertAgentProfileHostIsLocal({
      cwd: spawn.cwd,
      runtime: resolveAgentProfileSpawnRuntime({ spawn, settings })
    })
    return false
  } catch (error) {
    expect((error as Error).message).toBe('agent_profile_host_unsupported')
    return true
  }
}

describe('resolveAgentProfileSpawnRuntime with the host check', () => {
  it('refuses a WSL shell the window asked for, on any host', () => {
    expect(refuses({ cwd: 'C:\\repo', shellOverride: 'wsl.exe' })).toBe(true)
  })

  it('refuses the Windows shell setting wsl.exe on a Windows path', () => {
    onWindows()
    const runtime = resolveAgentProfileSpawnRuntime({
      spawn: { cwd: 'C:\\repo' },
      settings: { terminalWindowsShell: 'wsl.exe' }
    })
    expect(runtime).toEqual({
      platform: 'win32',
      pty: { shellOverride: 'wsl.exe', terminalWindowsWslDistro: null }
    })
    expect(refuses({ cwd: 'C:\\repo' }, { terminalWindowsShell: 'wsl.exe' })).toBe(true)
  })

  it('refuses a WSL project runtime on a Windows path', () => {
    onWindows()
    expect(
      resolveAgentProfileSpawnRuntime({ spawn: { projectRuntime: wslProject }, settings: {} })
    ).toEqual({
      platform: 'linux',
      pty: { shellOverride: 'wsl.exe', terminalWindowsWslDistro: 'Ubuntu' }
    })
    expect(refuses({ cwd: 'C:\\repo', projectRuntime: wslProject })).toBe(true)
  })

  it('starts on the Windows host when its project runtime replaces a wsl.exe setting', () => {
    onWindows()
    expect(
      refuses(
        { cwd: 'C:\\repo', projectRuntime: windowsProject },
        { terminalWindowsShell: 'wsl.exe' }
      )
    ).toBe(false)
  })

  it('starts with a Windows shell, as before', () => {
    onWindows()
    expect(refuses({ cwd: 'C:\\repo' }, { terminalWindowsShell: 'pwsh.exe' })).toBe(false)
    expect(refuses({ cwd: 'C:\\repo', shellOverride: 'git-bash' })).toBe(false)
    expect(refuses({ cwd: 'C:\\repo' }, undefined)).toBe(false)
  })

  it('returns the error the preflight fails a runtime that needs repair with', () => {
    onWindows()
    const runtime = resolveAgentProfileSpawnRuntime({
      spawn: {
        projectRuntime: {
          status: 'repair-required',
          repair: {
            projectId: 'p',
            preferredRuntime: { kind: 'wsl', distro: null },
            reason: 'wsl-unavailable',
            source: 'global-default',
            cacheKey: 'p:repair'
          }
        }
      },
      settings: {}
    })
    expect(runtime).toBeInstanceOf(Error)
    expect((runtime as Error).message).toMatch(/requires repair before terminal spawn/)
  })
})
