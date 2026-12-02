import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_PROFILE_SPAWN_ENV } from '../../../../../../shared/agent-profile/agent-profile-spawn-carrier'

// Why these tests: the profile id rides upstream's `env` from the tab startup to `pty:spawn`; they
// pin the upstream steps it relies on, so an upstream change there fails here instead of silently
// starting Claude without its profile files.

const K = AGENT_PROFILE_SPAWN_ENV

vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('@/store/index', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('@/lib/workspace/ownership/terminal-worktree-route', () => ({
  resolveTerminalWorktreeRoute: () => null
}))
vi.mock('@/components/terminal-pane/host-state/terminal-pane-owner-context', () => ({
  resolveTerminalPaneOwnerContext: () => ({
    folderWorkspace: null,
    worktree: null,
    connectionId: null,
    tab: null,
    route: null,
    runtimeOwners: [],
    mirroredRuntimeEnvironmentId: null,
    unresolved: false,
    runtimeEnvironmentId: null,
    selectedHost: { kind: 'local' }
  })
}))
vi.mock('@/components/terminal-pane/render-health/recovery/terminal-pane-recovery', () => ({
  settleTerminalPaneRecovery: vi.fn()
}))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: vi.fn() }))

import { initializePaneConnectionContext } from '@/components/terminal-pane/pty-connection/pane-connection-context'
import { bindDeferredColdRestoreAndSnapshot } from '@/components/terminal-pane/pty-connection/deferred-cold-restore-and-snapshot'
import { spawnIpcPty } from '@/components/terminal-pane/pty-transport/ipc/ipc-pty-spawn-request'
import type { ConnectPanePtySession } from '@/components/terminal-pane/pty-connection/connect-pane-pty-session'
import type { IpcPtyTransportOptions } from '@/components/terminal-pane/pty-transport/pty-transport-types'

const spawn = vi.fn((_opts: { env?: Record<string, string> }) => Promise.resolve({ id: 'pty-1' }))

beforeEach(() => {
  spawn.mockClear()
  vi.stubGlobal('window', { api: { pty: { spawn } } })
})

function paneSession(startupEnv: Record<string, string> | undefined): ConnectPanePtySession {
  const session = {
    deps: { worktreeId: 'wt-1', tabId: 'tab-1' },
    cacheKey: 'tab-1:leaf-1',
    paneStartup: startupEnv ? { command: 'claude', env: startupEnv } : null
  } as unknown as ConnectPanePtySession
  initializePaneConnectionContext(session)
  bindDeferredColdRestoreAndSnapshot(session)
  return session
}

function spawnedEnv(): Record<string, string> | undefined {
  return spawn.mock.calls.at(-1)?.[0].env
}

describe('profile marker on its way to pty:spawn', () => {
  it('reaches the first spawn of the pane through the pane env', async () => {
    const session = paneSession({ FOO: '1', [K]: 'p1' })
    expect(session.paneEnv).toMatchObject({ FOO: '1', [K]: 'p1', ORCA_PANE_KEY: 'tab-1:leaf-1' })
    await spawnIpcPty(
      { cwd: '/w', env: session.paneEnv } as IpcPtyTransportOptions,
      {
        cols: 80,
        rows: 24
      } as never
    )
    expect(spawnedEnv()?.[K]).toBe('p1')
  })

  it('stays on a later spawn of the same pane whose startup env replaces the pane env', async () => {
    const session = paneSession({ FOO: '1', [K]: 'p1' })
    // Cold restore, wake and restart hand their own env through this merge.
    const override = session.mergeStartupEnvWithPaneIdentity({ RESUME: '1' })
    expect(override).toMatchObject({ RESUME: '1', [K]: 'p1' })
    await spawnIpcPty(
      { cwd: '/w', env: session.paneEnv } as IpcPtyTransportOptions,
      {
        cols: 80,
        rows: 24,
        env: override
      } as never
    )
    expect(spawnedEnv()).toMatchObject({ RESUME: '1', [K]: 'p1' })
  })

  it('never appears in a pane whose start had no profile', async () => {
    const session = paneSession({ FOO: '1' })
    expect(session.paneEnv).not.toHaveProperty(K)
    expect(session.mergeStartupEnvWithPaneIdentity({ RESUME: '1' })).not.toHaveProperty(K)
    const plain = paneSession(undefined)
    await spawnIpcPty(
      { cwd: '/w', env: plain.paneEnv } as IpcPtyTransportOptions,
      {
        cols: 80,
        rows: 24
      } as never
    )
    expect(spawnedEnv()).not.toHaveProperty(K)
  })
})
