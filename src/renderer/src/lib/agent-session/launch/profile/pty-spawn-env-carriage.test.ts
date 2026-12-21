import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_PROFILE_SPAWN_ENV } from '../../../../../../shared/agent-profile/agent-profile-spawn-carrier'

// Why these tests: the profile id rides upstream's `env` from the tab startup to `pty:spawn`; they
// pin the upstream steps it relies on (pane env, transport options, spawn request), so an upstream
// change there fails here instead of silently starting Claude without its profile files.

const K = AGENT_PROFILE_SPAWN_ENV

// Why a state with agentStatusByPaneKey: buildPaneTransportOptions reads it for a pane without startup.
vi.mock('@/store', () => ({
  useAppStore: { getState: () => ({ agentStatusByPaneKey: new Map() }) }
}))
vi.mock('@/store/index', () => ({
  useAppStore: { getState: () => ({ agentStatusByPaneKey: new Map() }) }
}))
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
  settleTerminalPaneRecovery: vi.fn(),
  requestTerminalPaneRecovery: vi.fn()
}))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: vi.fn() }))

import { useAppStore } from '@/store'
import { initializePaneConnectionContext } from '@/components/terminal-pane/pty-connection/pane-connection-context'
import { bindDeferredColdRestoreAndSnapshot } from '@/components/terminal-pane/pty-connection/deferred-cold-restore-and-snapshot'
import { buildPaneTransportOptions } from '@/components/terminal-pane/pty-connection/pane-transport-options'
import { spawnIpcPty } from '@/components/terminal-pane/pty-transport/ipc/ipc-pty-spawn-request'
import type { ConnectPanePtySession } from '@/components/terminal-pane/pty-connection/connect-pane-pty-session'

const spawn = vi.fn((_opts: { env?: Record<string, string> }) => Promise.resolve({ id: 'pty-1' }))

beforeEach(() => {
  spawn.mockClear()
  vi.stubGlobal('window', { api: { pty: { spawn } } })
})

function paneSession(startupEnv: Record<string, string> | undefined): ConnectPanePtySession {
  const session = {
    deps: {
      worktreeId: 'wt-1',
      tabId: 'tab-1',
      cwd: '/w',
      isActiveRef: { current: true },
      isVisibleRef: { current: true }
    },
    pane: { leafId: 'leaf-1', terminal: { options: {} } },
    cacheKey: 'tab-1:leaf-1',
    paneStartup: startupEnv ? { command: 'claude', env: startupEnv } : null,
    getSleepingRecordForPane: () => null
  } as unknown as ConnectPanePtySession
  // Like connect-pane-pty.ts: the context reads the store state it is created with.
  initializePaneConnectionContext(session, useAppStore.getState())
  bindDeferredColdRestoreAndSnapshot(session)
  return session
}

// Why the real builder: it is the upstream step that hands paneEnv to the transport
// (`env: session.paneEnv`, installed by pane-transport-bootstrap.ts).
function spawnPane(session: ConnectPanePtySession, env?: Record<string, string>): Promise<unknown> {
  return spawnIpcPty(buildPaneTransportOptions(session), {
    cols: 80,
    rows: 24,
    ...(env ? { env } : {})
  } as never)
}

function spawnedEnv(): Record<string, string> | undefined {
  return spawn.mock.calls.at(-1)?.[0].env
}

describe('profile marker on its way to pty:spawn', () => {
  it('reaches the first spawn of the pane through the pane env', async () => {
    const session = paneSession({ FOO: '1', [K]: 'p1' })
    expect(session.paneEnv).toMatchObject({ FOO: '1', [K]: 'p1', ORCA_PANE_KEY: 'tab-1:leaf-1' })
    expect(buildPaneTransportOptions(session).env).toMatchObject({ [K]: 'p1' })
    await spawnPane(session)
    expect(spawnedEnv()?.[K]).toBe('p1')
  })

  it('stays on a later spawn of the same pane whose startup env replaces the pane env', async () => {
    const session = paneSession({ FOO: '1', [K]: 'p1' })
    // Cold restore, wake and restart hand their own env through this merge.
    const override = session.mergeStartupEnvWithPaneIdentity({ RESUME: '1' })
    expect(override).toMatchObject({ RESUME: '1', [K]: 'p1' })
    await spawnPane(session, override)
    expect(spawnedEnv()).toMatchObject({ RESUME: '1', [K]: 'p1' })
  })

  it('never appears in a pane whose start had no profile', async () => {
    const session = paneSession({ FOO: '1' })
    expect(session.paneEnv).not.toHaveProperty(K)
    expect(session.mergeStartupEnvWithPaneIdentity({ RESUME: '1' })).not.toHaveProperty(K)
    await spawnPane(session)
    expect(spawnedEnv()).not.toHaveProperty(K)
    const plain = paneSession(undefined)
    await spawnPane(plain)
    expect(spawnedEnv()).toMatchObject({ ORCA_PANE_KEY: 'tab-1:leaf-1' })
    expect(spawnedEnv()).not.toHaveProperty(K)
  })
})
