import { describe, expect, it, vi } from 'vitest'
import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import { AgentProfileLaunchError } from '../../../shared/agent-profile/claude-profile-startup-args'
import { parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import { agentProfileDigest } from './agent-profile-catalog-service'
import { resolveAgentProfileLaunchRequest } from './agent-profile-launch-request'
import { startProfileFromMap, type ProfileStartRuntime } from './agent-profile-map-start'

vi.mock('./agent-profile-launch-request', () => ({
  resolveAgentProfileLaunchRequest: vi.fn()
}))

const resolveRequest = vi.mocked(resolveAgentProfileLaunchRequest)

const worker = { id: 'worker', name: 'Worker', enabledPlugins: ['a@m'] }
const linked = { id: 'linked', name: 'Linked', accountId: 'acc' }
const settings = {
  agentProfiles: [worker, linked],
  agentProfileDefaultBaselines: {}
}
// A workspace without a worktree identity, as the plugin host gives it: its raw id.
const WORKSPACE_ID = 'repo-1::/work/repo'

function setup(
  overrides: {
    target?: unknown
    hostId?: string | null
    path?: string
    connectionId?: string | null
    folderHostId?: string
    repo?: unknown
    /** The one selector that finds the workspace, as in the runtime; others are not found. */
    selector?: string
  } = {}
) {
  const createTerminal = vi.fn().mockResolvedValue({ handle: 'term-1' })
  const target = overrides.target ?? {
    managedWorktree: {
      id: WORKSPACE_ID,
      hostId: 'hostId' in overrides ? overrides.hostId : 'local'
    },
    scope: {
      path: overrides.path ?? '/work/repo',
      connectionId: overrides.connectionId ?? null,
      repo: 'repo' in overrides ? overrides.repo : { path: '/work/repo', connectionId: null },
      folderWorkspace: overrides.folderHostId ? { executionHostId: overrides.folderHostId } : null
    }
  }
  const resolveTarget = vi.fn(async (selector: string, ..._rest: unknown[]) => {
    if (selector !== (overrides.selector ?? `id:${WORKSPACE_ID}`)) {
      throw new Error('selector_not_found')
    }
    return target
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the test fills in only the three runtime members the start reads.
  const runtime = {
    requireStore: () => ({ getSettings: () => settings, updateSettings: vi.fn() }),
    resolveManagedTerminalWorkspaceTarget: resolveTarget,
    createTerminal
  } as unknown as ProfileStartRuntime
  return { runtime, createTerminal, resolveTarget }
}

const request = (profile: ClaudeAgentProfile) => ({
  workspaceId: WORKSPACE_ID,
  profileId: profile.id,
  expectedDigest: agentProfileDigest(profile)
})

describe('startProfileFromMap', () => {
  it('starts Claude with the resolved profile in a new focused tab named after it', async () => {
    const launchRequest = { id: 'worker', rootDir: '/data', profile: worker }
    resolveRequest.mockResolvedValueOnce(launchRequest)
    const { runtime, createTerminal } = setup()

    await expect(startProfileFromMap(runtime, request(worker))).resolves.toEqual({ ok: true })

    expect(resolveRequest).toHaveBeenCalledWith(
      expect.objectContaining({ profileId: 'worker', agentId: 'claude', cwd: '/work/repo' })
    )
    expect(createTerminal).toHaveBeenCalledWith(`id:${WORKSPACE_ID}`, {
      startupAgent: 'claude',
      agentProfile: launchRequest,
      title: 'Worker',
      tabId: expect.any(String),
      leafId: expect.any(String),
      requireFreshPane: true,
      presentation: 'focused',
      agentLaunchViewer: expect.any(Function),
      wslUserAct: true
    })
    // A person who switched workspace during the start stays there: the tab is selected only
    // while the window still shows its workspace (see map-start-tab-viewer.test.ts).
    expect(createTerminal.mock.calls[0][1].agentLaunchViewer()).toBe('focus-in-workspace')
  })

  // The plugin host gives a workspace with a worktree identity as `identity:<key>`, which the
  // runtime finds only without `id:` in front (#155).
  it('starts in a workspace the plugin host names by its worktree identity', async () => {
    resolveRequest.mockResolvedValueOnce({ id: 'worker', rootDir: '/data', profile: worker })
    const identity = 'identity:wt2:local:7f3c9a'
    const { runtime, createTerminal } = setup({ selector: identity })

    await expect(
      startProfileFromMap(runtime, { ...request(worker), workspaceId: identity })
    ).resolves.toEqual({ ok: true })
    expect(createTerminal).toHaveBeenCalledWith(
      identity,
      expect.objectContaining({ startupAgent: 'claude', title: 'Worker' })
    )
  })

  it('names the pane the terminal opens in on the run record, so its chip and session binding find it', async () => {
    resolveRequest.mockClear()
    resolveRequest.mockResolvedValue({ id: 'worker', rootDir: '/data', profile: worker })
    const { runtime, createTerminal } = setup()

    await startProfileFromMap(runtime, request(worker))
    await startProfileFromMap(runtime, request(worker))

    const paneKeys = resolveRequest.mock.calls.map(([args]) => args.paneKey)
    const panes = createTerminal.mock.calls.map(([, opts]) => `${opts.tabId}:${opts.leafId}`)
    expect(paneKeys).toEqual(panes)
    for (const paneKey of paneKeys) {
      expect(parsePaneKey(paneKey ?? '')).not.toBeNull()
    }
    // Every start gets a pane of its own; a second start must not land in the first one's pane.
    expect(new Set(paneKeys).size).toBe(2)
    resolveRequest.mockReset()
  })

  it("passes the workspace's own repo to the resolver, or builds one from the folder when there is none", async () => {
    resolveRequest.mockClear()
    resolveRequest.mockResolvedValue({ id: 'worker', rootDir: '/data', profile: worker })
    const repo = { path: '/work/repo', connectionId: null }
    await startProfileFromMap(setup({ repo }).runtime, request(worker))
    expect(resolveRequest).toHaveBeenLastCalledWith(expect.objectContaining({ repo }))

    await startProfileFromMap(setup({ repo: null }).runtime, request(worker))
    expect(resolveRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        repo: { path: '/work/repo', connectionId: null, executionHostId: 'local' }
      })
    )
    resolveRequest.mockReset()
  })

  it.each([
    ['a remote host', { hostId: 'ssh:box' }, 'host_unsupported'],
    [
      'an SSH repo without a host id (only the connection id says it is remote)',
      { hostId: null, connectionId: 'conn-1' },
      'host_unsupported'
    ],
    [
      'a folder workspace on a runtime host, which wins over a local worktree host',
      { folderHostId: 'runtime:x' },
      'host_unsupported'
    ],
    ['a WSL folder', { path: '\\\\wsl.localhost\\Ubuntu\\home\\me\\repo' }, 'host_unsupported']
  ])('refuses %s before any file is written or terminal opened', async (_name, setupArgs, code) => {
    resolveRequest.mockClear()
    const { runtime, createTerminal } = setup(setupArgs)
    await expect(startProfileFromMap(runtime, request(worker))).resolves.toMatchObject({
      ok: false,
      code
    })
    expect(resolveRequest).not.toHaveBeenCalled()
    expect(createTerminal).not.toHaveBeenCalled()
  })

  it('refuses an account profile, an unknown profile, a changed profile and a missing workspace', async () => {
    resolveRequest.mockClear()
    const { runtime, createTerminal } = setup()
    await expect(startProfileFromMap(runtime, request(linked))).resolves.toMatchObject({
      code: 'account_unsupported'
    })
    await expect(
      startProfileFromMap(runtime, { ...request(worker), profileId: 'gone' })
    ).resolves.toMatchObject({ code: 'unknown' })
    await expect(
      startProfileFromMap(runtime, { ...request(worker), expectedDigest: 'f'.repeat(64) })
    ).resolves.toMatchObject({ code: 'stale' })
    const floating = setup({ target: { managedWorktree: null, scope: { path: '/home' } } })
    await expect(startProfileFromMap(floating.runtime, request(worker))).resolves.toMatchObject({
      code: 'no_workspace'
    })
    expect(resolveRequest).not.toHaveBeenCalled()
    expect(createTerminal).not.toHaveBeenCalled()
    expect(floating.createTerminal).not.toHaveBeenCalled()
  })

  // Why the runtime must not be asked: for a registered repo id it throws instead of not finding
  // it (`WorktreeIdRequiresFullPathError`), and any other guess could find a wrong workspace.
  it('refuses an id of a form the plugin host never gives before the runtime is asked', async () => {
    resolveRequest.mockClear()
    const { runtime, createTerminal, resolveTarget } = setup()
    await expect(
      startProfileFromMap(runtime, { ...request(worker), workspaceId: 'repo-1' })
    ).resolves.toMatchObject({ ok: false, code: 'no_workspace' })
    expect(resolveTarget).not.toHaveBeenCalled()
    expect(resolveRequest).not.toHaveBeenCalled()
    expect(createTerminal).not.toHaveBeenCalled()
  })

  it("reports a profile the spawn refuses with main's wording and its findings, without a terminal", async () => {
    const findings = [
      {
        code: 'plugin_missing',
        severity: 'error',
        subject: 'a@m',
        message: 'Plugin a@m is not installed here.'
      }
    ] as const
    resolveRequest.mockRejectedValueOnce(
      new AgentProfileLaunchError('agent_profile_preflight_failed', [...findings])
    )
    const { runtime, createTerminal } = setup()
    const answer = await startProfileFromMap(runtime, request(worker))
    expect(answer).toMatchObject({ ok: false, code: 'preflight_failed', findings })
    expect(createTerminal).not.toHaveBeenCalled()
  })

  it('turns a refusal raised while the terminal is created into an answer, never a bare start', async () => {
    resolveRequest.mockResolvedValueOnce({ id: 'worker', rootDir: '/data', profile: worker })
    const { runtime, createTerminal } = setup()
    createTerminal.mockRejectedValueOnce(
      new AgentProfileLaunchError('agent_profile_host_unsupported')
    )
    await expect(startProfileFromMap(runtime, request(worker))).resolves.toMatchObject({
      ok: false,
      code: 'host_unsupported'
    })
  })

  // The panels put this detail behind their localized "The start failed:" (#104): an English
  // sentence of main's own would read as Orca's error text in a German UI.
  it("gives a failed launch only Orca's error text as its detail, never English words of its own", async () => {
    resolveRequest.mockResolvedValue({ id: 'worker', rootDir: '/data', profile: worker })
    const { runtime, createTerminal } = setup()
    createTerminal.mockRejectedValueOnce(new Error('spawn EACCES'))
    await expect(startProfileFromMap(runtime, request(worker))).resolves.toEqual({
      ok: false,
      code: 'launch_failed',
      message: 'spawn EACCES'
    })
    createTerminal.mockRejectedValueOnce('not an Error')
    await expect(startProfileFromMap(runtime, request(worker))).resolves.toEqual({
      ok: false,
      code: 'launch_failed',
      message: ''
    })
  })

  it('answers a runtime without a profile store with an empty detail', async () => {
    const { runtime } = setup()
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a store without updateSettings, as a headless fixture has.
    const headless = {
      ...runtime,
      requireStore: () => ({ getSettings: () => settings })
    } as unknown as ProfileStartRuntime
    await expect(startProfileFromMap(headless, request(worker))).resolves.toEqual({
      ok: false,
      code: 'launch_failed',
      message: ''
    })
  })

  it('checks the runtime the terminal will run in before the resolver writes anything (#129)', async () => {
    resolveRequest.mockResolvedValueOnce({ id: 'worker', rootDir: '/data', profile: worker })
    const { runtime } = setup({ path: 'C:\\work\\repo' })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the start reads only getSettings and updateSettings of this store.
    const withWslShell = {
      ...runtime,
      requireStore: () => ({
        getSettings: () => ({ ...settings, terminalWindowsShell: 'wsl.exe' }),
        updateSettings: vi.fn()
      })
    } as unknown as ProfileStartRuntime
    await startProfileFromMap(withWslShell, request(worker))
    const launchRuntime = resolveRequest.mock.calls.at(-1)?.[0].launchRuntime
    // Why stubbed: the Windows shell setting only applies on a Windows host; every OS runs this test.
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { value: 'win32' })
    try {
      expect(launchRuntime?.()).toEqual({
        platform: 'win32',
        pty: { shellOverride: 'wsl.exe', terminalWindowsWslDistro: null }
      })
    } finally {
      Object.defineProperty(process, 'platform', platform)
    }
  })
})
