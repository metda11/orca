import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PtyIpcSpawnState } from '../../ipc/pty/ipc/spawn-state'

// #143: upstream's window-spawn preflight, run for real down to the PTY options it settles on. The
// profile step hands it the PTY it checked; a shell setting changed since must not reach the PTY.

vi.mock('../../providers/local-pty/local-pty-provider', () => ({ LocalPtyProvider: class {} }))
vi.mock('../../ipc/pty/provider/registry', () => ({ getProvider: () => ({}) }))
vi.mock('../../ipc/pty/host-env/fresh-spawn-routing', () => ({
  isClaudeLaunchCommand: () => false,
  recoverFreshSpawnProviderRouting: () => undefined,
  routesFreshSpawnsToLocalProvider: () => true
}))

import { preparePtyIpcSpawnPreflight } from '../../ipc/pty/ipc/spawn-preflight'

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform)
})

function spawnState(): PtyIpcSpawnState {
  // Why stubbed: the Windows shell setting only applies on a Windows host; every OS runs this test.
  Object.defineProperty(process, 'platform', { value: 'win32' })
  return {
    args: { cols: 80, rows: 24, cwd: 'C:\\repo', worktreeId: 'wt-1', command: 'claude' },
    deps: {
      // Already wsl.exe when the preflight reads it: the user changed it after the profile check.
      getSettings: () => ({ terminalWindowsShell: 'wsl.exe' }),
      assertWorkspaceAcceptsNewPty: () => undefined,
      resolvePtySpawnStartupCwd: (_id: string | undefined, cwd: string | undefined) => cwd,
      transitionSpawnHiddenRendererPtyDeliveryState: () => undefined
    },
    spawnTiming: { mark: () => undefined },
    earlyStablePaneOwner: null
  } as unknown as PtyIpcSpawnState
}

describe('window-spawn preflight with the PTY the profile step checked', () => {
  it('spawns with that PTY, not with the shell setting read again', async () => {
    const ctx = spawnState()
    const checked = { shellOverride: 'powershell.exe', terminalWindowsWslDistro: null }
    await preparePtyIpcSpawnPreflight(ctx, checked)
    expect(ctx.terminalRuntimeOptions).toEqual(checked)
    expect(ctx.expectedWslDistro).toBeNull()
  })

  it('reads the setting itself for a start without a profile, as upstream does', async () => {
    const ctx = spawnState()
    await preparePtyIpcSpawnPreflight(ctx)
    expect(ctx.terminalRuntimeOptions.shellOverride).toBe('wsl.exe')
  })
})
