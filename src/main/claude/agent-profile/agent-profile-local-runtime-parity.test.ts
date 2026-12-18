import { afterEach, describe, expect, it } from 'vitest'
import type { ProjectExecutionRuntimeResolution } from '../../../shared/execution-host/project-execution-runtime'
import { localSpawnRunsAgentProfileElsewhere } from '../../../shared/agent-profile/agent-profile-local-runtime'
import { assertAgentProfileHostIsLocal } from './agent-profile-host-check'
import { resolveAgentProfileSpawnRuntime } from './agent-profile-spawn-runtime'

// #130: the renderer refuses a profile start before a tab opens; it may never decide otherwise than
// main's profile step, which resolves the PTY with `resolveLocalPtyOptions` (#122).

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform)
})

const wsl: ProjectExecutionRuntimeResolution = {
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
const windowsHost: ProjectExecutionRuntimeResolution = {
  status: 'resolved',
  runtime: {
    kind: 'windows-host',
    hostPlatform: 'win32',
    projectId: 'p',
    reason: 'project-override',
    cacheKey: 'p:windows-host'
  }
}
const repair: ProjectExecutionRuntimeResolution = {
  status: 'repair-required',
  repair: {
    projectId: 'p',
    preferredRuntime: { kind: 'wsl', distro: null },
    reason: 'wsl-unavailable',
    source: 'global-default',
    cacheKey: 'p:repair'
  }
}

const settingsShells = [
  undefined,
  'powershell.exe',
  'pwsh.exe',
  'wsl.exe',
  'C:\\Windows\\System32\\wsl.exe'
]
const tabShells = [undefined, 'cmd.exe', 'git-bash', 'wsl.exe']
const projectRuntimes = [undefined, wsl, windowsHost, repair]
const cwds = ['C:\\repo', '\\\\wsl$\\Ubuntu\\home\\me\\repo']

/** Main refuses the profile start (a repair error is main's own failure, not a profile refusal). */
function mainRefuses(input: {
  cwd: string
  shellOverride: string | undefined
  projectRuntime: ProjectExecutionRuntimeResolution | undefined
  settings: { terminalWindowsShell?: string; terminalDefaultShell?: string }
}): boolean {
  const runtime = resolveAgentProfileSpawnRuntime({
    spawn: {
      cwd: input.cwd,
      ...(input.shellOverride ? { shellOverride: input.shellOverride } : {}),
      ...(input.projectRuntime ? { projectRuntime: input.projectRuntime } : {})
    },
    settings: input.settings
  })
  if (runtime instanceof Error) {
    return false
  }
  try {
    assertAgentProfileHostIsLocal({ cwd: input.cwd, runtime })
    return false
  } catch {
    return true
  }
}

describe('the renderer decides a profile start like main', () => {
  it.each(['win32', 'linux'] as const)('agrees on every shell and runtime (%s host)', (host) => {
    // Why stubbed: the Windows shell settings and project runtimes only apply on a Windows host.
    Object.defineProperty(process, 'platform', { value: host })
    const verdicts = new Set<boolean>()
    for (const settingsShell of settingsShells) {
      for (const shellOverride of tabShells) {
        for (const projectRuntime of host === 'win32' ? projectRuntimes : [undefined]) {
          for (const cwd of cwds) {
            const settings = {
              ...(settingsShell ? { terminalWindowsShell: settingsShell } : {}),
              ...(settingsShell ? { terminalDefaultShell: settingsShell } : {})
            }
            const input = { cwd, shellOverride, projectRuntime, settings }
            const expected = mainRefuses(input)
            verdicts.add(expected)
            expect(
              localSpawnRunsAgentProfileElsewhere({ hostPlatform: host, ...input }),
              JSON.stringify(input)
            ).toBe(expected)
          }
        }
      }
    }
    // Both verdicts occur, so the agreement is not vacuous.
    expect([...verdicts].sort()).toEqual([false, true])
  })
})
