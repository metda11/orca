import { describe, expect, it, vi } from 'vitest'
import { previewProfileFromMap, type ProfilePreflightRuntime } from './agent-profile-map-preflight'

const worker = { id: 'worker', name: 'Worker', enabledPlugins: ['a@m'] }
const settings = { agentProfiles: [worker], agentProfileDefaultBaselines: {} }
const finding = {
  code: 'plugin_missing' as const,
  severity: 'error' as const,
  message: 'Plugin a@m is not installed.',
  subject: 'a@m'
}

// A workspace without a worktree identity, as the plugin host gives it: its raw id.
const WORKSPACE_ID = 'repo-1::/work/repo'

function setup(
  overrides: {
    target?: unknown
    hostId?: string | null
    resolveError?: Error
    /** The one selector that finds the workspace, as in the runtime; others are not found. */
    selector?: string
  } = {}
) {
  const target = overrides.target ?? {
    managedWorktree: {
      id: WORKSPACE_ID,
      hostId: 'hostId' in overrides ? overrides.hostId : 'local'
    },
    scope: {
      path: '/work/repo',
      connectionId: null,
      repo: { path: '/work/repo', connectionId: null },
      folderWorkspace: null
    }
  }
  const resolveTarget = vi.fn(async (selector: string, ..._rest: unknown[]) => {
    if (overrides.resolveError) {
      throw overrides.resolveError
    }
    if (selector !== (overrides.selector ?? `id:${WORKSPACE_ID}`)) {
      throw new Error('selector_not_found')
    }
    return target
  })
  const updateSettings = vi.fn()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the test fills in only the two runtime members the preview reads.
  const runtime = {
    requireStore: () => ({ getSettings: () => settings, updateSettings }),
    resolveManagedTerminalWorkspaceTarget: resolveTarget
  } as unknown as ProfilePreflightRuntime
  const runPreflight = vi.fn().mockResolvedValue([finding])
  return { runtime, runPreflight, resolveTarget }
}

const request = { workspaceId: WORKSPACE_ID, profileId: 'worker' }

describe('previewProfileFromMap', () => {
  it('runs the preflight for the catalog profile in the workspace folder', async () => {
    const { runtime, runPreflight, resolveTarget } = setup()
    await expect(previewProfileFromMap(runtime, request, runPreflight)).resolves.toEqual({
      status: 'checked',
      findings: [finding]
    })
    expect(resolveTarget).toHaveBeenCalledWith(`id:${WORKSPACE_ID}`, undefined, false)
    expect(runPreflight).toHaveBeenCalledWith({
      profile: expect.objectContaining({ id: 'worker' }),
      cwd: '/work/repo'
    })
  })

  // Before #155 the preview asked for `id:identity:...`, found nothing and skipped silently.
  it('checks a workspace the plugin host names by its worktree identity', async () => {
    const identity = 'identity:wt2:local:7f3c9a'
    const { runtime, runPreflight } = setup({ selector: identity })
    await expect(
      previewProfileFromMap(runtime, { ...request, workspaceId: identity }, runPreflight)
    ).resolves.toEqual({ status: 'checked', findings: [finding] })
    expect(runPreflight).toHaveBeenCalledWith(expect.objectContaining({ cwd: '/work/repo' }))
  })

  it('skips a workspace that is gone or has no folder of its own', async () => {
    for (const overrides of [
      { resolveError: new Error('selector_not_found') },
      { target: { managedWorktree: null, scope: { path: '/x' } } }
    ]) {
      const { runtime, runPreflight } = setup(overrides)
      await expect(previewProfileFromMap(runtime, request, runPreflight)).resolves.toEqual({
        status: 'skipped',
        reason: 'no_workspace'
      })
      expect(runPreflight).not.toHaveBeenCalled()
    }
  })

  it('skips an id of a form the plugin host never gives before the runtime is asked', async () => {
    const { runtime, runPreflight, resolveTarget } = setup()
    await expect(
      previewProfileFromMap(runtime, { ...request, workspaceId: 'repo-1' }, runPreflight)
    ).resolves.toEqual({ status: 'skipped', reason: 'no_workspace' })
    expect(resolveTarget).not.toHaveBeenCalled()
    expect(runPreflight).not.toHaveBeenCalled()
  })

  it('skips a remote workspace, where the start would refuse anyway', async () => {
    const { runtime, runPreflight } = setup({ hostId: 'ssh:box' })
    await expect(previewProfileFromMap(runtime, request, runPreflight)).resolves.toEqual({
      status: 'skipped',
      reason: 'host_unsupported'
    })
    expect(runPreflight).not.toHaveBeenCalled()
  })

  it('skips a profile the catalog does not know', async () => {
    const { runtime, runPreflight } = setup()
    await expect(
      previewProfileFromMap(runtime, { ...request, profileId: 'gone' }, runPreflight)
    ).resolves.toEqual({ status: 'skipped', reason: 'unknown' })
  })

  it('passes other errors of the workspace lookup on as a failure', async () => {
    const { runtime, runPreflight } = setup({ resolveError: new Error('boom') })
    await expect(previewProfileFromMap(runtime, request, runPreflight)).rejects.toThrow('boom')
  })
})
