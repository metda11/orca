import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_PROFILE_SPAWN_ENV } from '../../../shared/agent-profile/agent-profile-spawn-carrier'
import type { ProjectExecutionRuntimeResolution } from '../../../shared/execution-host/project-execution-runtime'
import type { PtySpawnIpcArgs, PtySpawnIpcDeps } from '../../ipc/pty/ipc/spawn-types'
import type * as SpawnPreparation from './agent-profile-spawn-preparation'

// Wiring of the profile step into upstream's `runPtyIpcSpawn`: every other spawn step is a double
// that records what it saw, so the test pins order and what the marker reaches.

const K = AGENT_PROFILE_SPAWN_ENV

const seen = vi.hoisted(() => ({
  steps: [] as string[],
  hookEnv: undefined as Record<string, string> | undefined,
  assembledEnv: undefined as Record<string, string> | undefined,
  stableOwner: null as unknown,
  preflightPty: undefined as unknown,
  plannedRuntime: undefined as unknown
}))

vi.mock('../../ipc/pty/spawn/spawn-operation', () => ({
  normalizePtySpawnSessionId: (id: unknown) => id,
  runPtySpawn: async (op: { admission?: Promise<void>; prepare: () => Promise<void> }) => {
    await op.admission
    await op.prepare()
    seen.steps.push('spawn')
    return { result: { id: 'pty-1' } }
  }
}))
vi.mock('../../ipc/pty/spawn/spawn-outcome', () => ({ requireAcceptedSpawn: vi.fn() }))
vi.mock('../../ipc/pty/ipc/spawn-state', () => ({
  // runPtyIpcSpawn reads the Codex resume state after the spawn; a plain start has none.
  createPtyIpcSpawnState: (deps: unknown, args: unknown) => ({ deps, args, codexResumeLaunch: {} })
}))
vi.mock('../../ipc/pty/ipc/spawn-begin', () => ({
  checkPtyIpcLaunchPane: async () => undefined,
  resolveEarlyPaneKey: (args: { tabId?: string; leafId?: string }) =>
    args.tabId && args.leafId ? `${args.tabId}:${args.leafId}` : null
}))
vi.mock('../../ipc/pty/ipc/spawn-push-target-materialization', () => ({
  triggerPtySpawnPushTargetMaterialization: vi.fn()
}))
vi.mock('../../ipc/pty/pane/stable-owner', () => ({
  resolveStablePaneOwner: () => seen.stableOwner
}))
vi.mock('../../ipc/pty/pane/replaced-pane-owner', () => ({
  excludeReplacedPaneOwner: (owner: unknown) => owner
}))
vi.mock('../../ipc/pty/pane/pane-owner-replacement', () => ({ stopReplacedPaneOwner: vi.fn() }))
vi.mock('../../ipc/pty/ipc/spawn-absent-binding-swap', () => ({
  keepAbsentBindingForSwap: vi.fn()
}))
vi.mock('../../ipc/pty/ipc/spawn-agent-launch', () => ({
  planPaneAgentLaunch: async (ctx: { paneAgentLaunch?: unknown }) => {
    seen.steps.push('plan')
    ctx.paneAgentLaunch = { launchRuntime: seen.plannedRuntime }
  }
}))
vi.mock('../../ipc/pty/ipc/spawn-agent-launch-end', () => ({ endPaneAgentLaunch: vi.fn() }))
vi.mock('../../ipc/pty/spawn/spawn-agent-launch-plugin-hook', () => ({
  applyAgentLaunchPluginHook: async (args: { env?: Record<string, string> }) => {
    seen.steps.push('hook')
    seen.hookEnv = args.env
    return args
  }
}))
vi.mock('../../ipc/pty/ipc/spawn-preflight', () => ({
  preparePtyIpcSpawnPreflight: async (_ctx: unknown, profilePty?: unknown) => {
    seen.steps.push('preflight')
    seen.preflightPty = profilePty
  }
}))
vi.mock('../../ipc/pty/ipc/spawn-env', () => ({
  assemblePtyIpcSpawnEnv: async (ctx: { args: { env?: Record<string, string> } }) => {
    seen.steps.push('env')
    seen.assembledEnv = ctx.args.env
  }
}))
vi.mock('../../ipc/pty/ipc/spawn-qoder-command', () => ({ preparePtyIpcQoderCommand: vi.fn() }))
vi.mock('../../ipc/pty/ipc/spawn-options', () => ({ buildPtyIpcSpawnOptions: vi.fn() }))
vi.mock('../../ipc/pty/ipc/spawn-commit', () => ({ commitPtyIpcSpawn: vi.fn() }))
vi.mock('../../ipc/pty/pane/attach-only-view', () => ({ attachOnlyViewOf: () => undefined }))
vi.mock('../../ipc/pty/ipc/closed-pane-spawn-refusal', () => ({ refuseClosedPaneSpawn: vi.fn() }))
vi.mock('./agent-profile-catalog-service', () => ({
  loadAgentProfileCatalog: async () => ({
    entries: [{ profile: { id: 'p1', name: 'P', mcpServers: { s: { command: 'x' } } } }]
  })
}))
vi.mock('./agent-profile-spawn-preparation', async (importOriginal) => {
  const actual = await importOriginal<typeof SpawnPreparation>()
  return {
    prepareAgentProfileForPtySpawn: vi.fn(
      async (args: { profileId: unknown; connectionId?: string | null }) => {
        seen.steps.push('profile')
        if (args.profileId === 'p1' && !args.connectionId) {
          return { id: 'p1' }
        }
        // Refusals run the real checks, which throw before anything touches disk.
        return actual.prepareAgentProfileForPtySpawn(args as never)
      }
    ),
    detachAgentProfileFromPane: vi.fn(() => {
      seen.steps.push('detach')
    })
  }
})

import { runPtyIpcSpawn } from '../../ipc/pty/ipc/spawn-run'
import {
  detachAgentProfileFromPane,
  prepareAgentProfileForPtySpawn
} from './agent-profile-spawn-preparation'

const deps = { store: {} } as unknown as PtySpawnIpcDeps

function request(env: Record<string, string>, extra: Partial<PtySpawnIpcArgs> = {}) {
  return {
    cols: 80,
    rows: 24,
    cwd: '/work',
    worktreeId: 'wt-1',
    tabId: 'tab-1',
    leafId: 'leaf-1',
    command: 'claude --settings x',
    launchAgent: 'claude',
    env: { ORCA_PANE_KEY: 'tab-1:leaf-1', ...env },
    ...extra
  } as PtySpawnIpcArgs
}

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!

function onWindows(): void {
  // Why stubbed: the Windows shell settings and project runtimes only apply on a Windows host;
  // every OS runs this test.
  Object.defineProperty(process, 'platform', { value: 'win32' })
}

function projectRuntime(kind: 'wsl' | 'repair'): ProjectExecutionRuntimeResolution {
  return kind === 'wsl'
    ? {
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
    : {
        status: 'repair-required',
        repair: {
          projectId: 'p',
          preferredRuntime: { kind: 'wsl', distro: null },
          reason: 'wsl-unavailable',
          source: 'global-default',
          cacheKey: 'p:repair'
        }
      }
}

beforeEach(() => {
  seen.steps = []
  seen.hookEnv = undefined
  seen.assembledEnv = undefined
  seen.stableOwner = null
  seen.preflightPty = undefined
  seen.plannedRuntime = undefined
  vi.mocked(prepareAgentProfileForPtySpawn).mockClear()
  vi.mocked(detachAgentProfileFromPane).mockClear()
})

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform)
})

describe('runPtyIpcSpawn with the profile marker', () => {
  it('prepares the profile once, before preflight, and no later step sees the marker', async () => {
    const ipc = request({ [K]: 'p1' })
    await runPtyIpcSpawn(deps, ipc)
    expect(prepareAgentProfileForPtySpawn).toHaveBeenCalledTimes(1)
    expect(prepareAgentProfileForPtySpawn).toHaveBeenCalledWith({
      profileId: 'p1',
      connectionId: undefined,
      cwd: '/work',
      paneKey: 'tab-1:leaf-1',
      settings: { agentProfiles: [{ id: 'p1', name: 'P', mcpServers: { s: { command: 'x' } } }] }
    })
    expect(seen.steps).toEqual(['hook', 'profile', 'preflight', 'env', 'spawn'])
    expect(seen.hookEnv).toEqual({ ORCA_PANE_KEY: 'tab-1:leaf-1' })
    expect(seen.assembledEnv).toEqual({ ORCA_PANE_KEY: 'tab-1:leaf-1' })
    expect(detachAgentProfileFromPane).not.toHaveBeenCalled()
    // The IPC args stay as the window sent them.
    expect(ipc.env?.[K]).toBe('p1')
  })

  it('refuses a remote pane before anything spawns', async () => {
    await expect(
      runPtyIpcSpawn(deps, request({ [K]: 'p1' }, { connectionId: 'ssh-1' }))
    ).rejects.toThrow('agent_profile_host_unsupported')
    expect(seen.steps).not.toContain('preflight')
    expect(seen.steps).not.toContain('spawn')
  })

  it('refuses a WSL shell on a Windows path before any profile file is written (#122)', async () => {
    await expect(
      runPtyIpcSpawn(deps, request({ [K]: 'p1' }, { cwd: 'C:\\repo', shellOverride: 'wsl.exe' }))
    ).rejects.toThrow('agent_profile_host_unsupported')
    // The preparation writes the files; it never ran, and neither did preflight or the PTY.
    expect(prepareAgentProfileForPtySpawn).not.toHaveBeenCalled()
    expect(seen.steps).toEqual(['hook'])
  })

  it('refuses the wsl.exe Windows shell setting the preflight would pick (#122)', async () => {
    onWindows()
    const wslDeps = {
      store: {},
      getSettings: () => ({ terminalWindowsShell: 'wsl.exe' })
    } as unknown as PtySpawnIpcDeps
    await expect(
      runPtyIpcSpawn(wslDeps, request({ [K]: 'p1' }, { cwd: 'C:\\repo' }))
    ).rejects.toThrow('agent_profile_host_unsupported')
    expect(prepareAgentProfileForPtySpawn).not.toHaveBeenCalled()
    expect(seen.steps).toEqual(['hook'])
  })

  it('refuses the WSL project runtime the window sent with a Windows path (#122)', async () => {
    onWindows()
    await expect(
      runPtyIpcSpawn(
        deps,
        request({ [K]: 'p1' }, { cwd: 'C:\\repo', projectRuntime: projectRuntime('wsl') })
      )
    ).rejects.toThrow('agent_profile_host_unsupported')
    expect(prepareAgentProfileForPtySpawn).not.toHaveBeenCalled()
    expect(seen.steps).toEqual(['hook'])
  })

  it('fails a project runtime that needs repair before any profile file or run is written', async () => {
    onWindows()
    await expect(
      runPtyIpcSpawn(
        deps,
        request({ [K]: 'p1' }, { cwd: 'C:\\repo', projectRuntime: projectRuntime('repair') })
      )
    ).rejects.toThrow(/requires repair before terminal spawn/)
    // The error the preflight would throw, only before the preparation writes files and the run.
    expect(prepareAgentProfileForPtySpawn).not.toHaveBeenCalled()
    expect(seen.steps).toEqual(['hook'])
  })

  it('refuses an empty id instead of treating it as a start without a profile', async () => {
    await expect(runPtyIpcSpawn(deps, request({ [K]: '' }))).rejects.toThrow(
      'agent_profile_id_invalid'
    )
    expect(detachAgentProfileFromPane).not.toHaveBeenCalled()
    expect(seen.steps).not.toContain('spawn')
  })

  it('releases the pane when a start without a profile takes it over', async () => {
    await runPtyIpcSpawn(deps, request({}))
    expect(prepareAgentProfileForPtySpawn).not.toHaveBeenCalled()
    expect(detachAgentProfileFromPane).toHaveBeenCalledWith('tab-1:leaf-1')
  })

  it('leaves a pane that already has a live owner alone', async () => {
    seen.stableOwner = { ptyId: 'pty-0' }
    await runPtyIpcSpawn(deps, request({ [K]: 'p1' }))
    expect(prepareAgentProfileForPtySpawn).not.toHaveBeenCalled()
    expect(detachAgentProfileFromPane).not.toHaveBeenCalled()
    expect(seen.assembledEnv).not.toHaveProperty(K)
  })
})

describe('the profile check and the PTY share one runtime (#143)', () => {
  const powershell = { shellOverride: 'powershell.exe', terminalWindowsWslDistro: null }

  it('hands the preflight the PTY it checked, though the shell setting changes in between', async () => {
    onWindows()
    let reads = 0
    // The first read is the profile step's; the setting is wsl.exe by the time anything reads it again.
    const changingDeps = {
      store: {},
      getSettings: () => ({ terminalWindowsShell: reads++ === 0 ? 'powershell.exe' : 'wsl.exe' })
    } as unknown as PtySpawnIpcDeps
    await runPtyIpcSpawn(changingDeps, request({ [K]: 'p1' }, { cwd: 'C:\\repo' }))
    expect(prepareAgentProfileForPtySpawn).toHaveBeenCalledTimes(1)
    expect(seen.preflightPty).toEqual(powershell)
  })

  it('checks a planned launch by the PTY its command was quoted for, not by the settings', async () => {
    onWindows()
    seen.plannedRuntime = { platform: 'win32', pty: powershell }
    const wslDeps = {
      store: {},
      getSettings: () => ({ terminalWindowsShell: 'wsl.exe' })
    } as unknown as PtySpawnIpcDeps
    await runPtyIpcSpawn(
      wslDeps,
      request({ [K]: 'p1' }, { cwd: 'C:\\repo', agentLaunch: {} as PtySpawnIpcArgs['agentLaunch'] })
    )
    expect(prepareAgentProfileForPtySpawn).toHaveBeenCalledTimes(1)
    expect(seen.preflightPty).toEqual(powershell)
  })

  it('refuses a planned launch whose PTY runs in WSL before any profile file is written', async () => {
    onWindows()
    seen.plannedRuntime = {
      platform: 'linux',
      pty: { shellOverride: 'wsl.exe', terminalWindowsWslDistro: 'Ubuntu' }
    }
    await expect(
      runPtyIpcSpawn(
        deps,
        request(
          { [K]: 'p1' },
          { cwd: 'C:\\repo', agentLaunch: {} as PtySpawnIpcArgs['agentLaunch'] }
        )
      )
    ).rejects.toThrow('agent_profile_host_unsupported')
    expect(prepareAgentProfileForPtySpawn).not.toHaveBeenCalled()
    expect(seen.steps).toEqual(['plan', 'hook'])
  })

  it('leaves the preflight to resolve a start without a profile itself', async () => {
    await runPtyIpcSpawn(deps, request({}))
    expect(seen.preflightPty).toBeUndefined()
  })
})
