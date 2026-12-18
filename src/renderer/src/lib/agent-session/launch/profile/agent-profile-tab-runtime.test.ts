import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectExecutionRuntimeResolution } from '../../../../../../shared/execution-host/project-execution-runtime'
import type { AppState } from '@/store/types'

// #130: a new profile tab is refused before it opens when main would refuse its spawn. The inputs
// are the ones that spawn sends: the shell createTab gives the tab and the pane's project runtime.

const h = vi.hoisted(() => ({
  platform: 'win32' as NodeJS.Platform,
  tabShell: undefined as string | undefined,
  projectRuntime: undefined as unknown,
  runtimeArgs: [] as unknown[]
}))

vi.mock('@/app-shell/platform/renderer-app-platform', () => ({
  getRendererAppPlatform: () => h.platform
}))
vi.mock('@/store/terminals/tabs/creation/terminal-created-shell', () => ({
  resolveTerminalCreatedShell: () => ({ createdShellOverride: h.tabShell })
}))
vi.mock('@/runtime/hosts/preflight/local-preflight-context', () => ({
  getLocalProjectExecutionRuntimeContext: (...args: unknown[]) => {
    h.runtimeArgs = args
    return h.projectRuntime
  }
}))
vi.mock('@/runtime/hosts/capabilities/windows-terminal-capabilities', () => ({
  hasCachedWindowsTerminalCapabilities: () => true,
  getCachedWindowsTerminalCapabilities: () => ({ wslAvailable: true, wslDistros: ['Ubuntu'] })
}))

import { agentProfileTabRunsElsewhere } from './agent-profile-tab-runtime'

function store(terminalWindowsShell: string): AppState {
  return {
    settings: { terminalWindowsShell },
    getKnownWorktreeById: () => ({ path: 'C:\\repo' })
  } as unknown as AppState
}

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

beforeEach(() => {
  h.platform = 'win32'
  h.tabShell = undefined
  h.projectRuntime = undefined
})

describe('agentProfileTabRunsElsewhere', () => {
  it('sees the WSL shell a new tab gets on a Windows path', () => {
    h.tabShell = 'wsl.exe'
    expect(agentProfileTabRunsElsewhere(store('wsl.exe'), 'wt-1')).toBe(true)
  })

  it('sees a WSL project runtime, read with the WSL facts the pane reads', () => {
    h.tabShell = 'wsl.exe'
    h.projectRuntime = wsl
    expect(agentProfileTabRunsElsewhere(store('powershell.exe'), 'wt-1')).toBe(true)
    expect(h.runtimeArgs.slice(1)).toEqual([
      'wt-1',
      undefined,
      { wslAvailable: true, availableWslDistros: ['Ubuntu'] }
    ])
  })

  it('lets a Windows shell start, as main does', () => {
    h.tabShell = 'powershell.exe'
    expect(agentProfileTabRunsElsewhere(store('powershell.exe'), 'wt-1')).toBe(false)
  })

  it('leaves a project runtime that needs repair to main, which fails it with its own error', () => {
    h.tabShell = 'wsl.exe'
    h.projectRuntime = {
      status: 'repair-required',
      repair: {
        projectId: 'p',
        preferredRuntime: { kind: 'wsl', distro: null },
        reason: 'wsl-unavailable',
        source: 'global-default',
        cacheKey: 'p:repair'
      }
    }
    expect(agentProfileTabRunsElsewhere(store('wsl.exe'), 'wt-1')).toBe(false)
  })
})
