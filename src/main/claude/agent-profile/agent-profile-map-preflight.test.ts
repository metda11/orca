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

function setup(overrides: { target?: unknown; hostId?: string | null; resolveError?: Error } = {}) {
  const resolveTarget = overrides.resolveError
    ? vi.fn().mockRejectedValue(overrides.resolveError)
    : vi.fn().mockResolvedValue(
        overrides.target ?? {
          managedWorktree: {
            id: 'wt-1',
            hostId: 'hostId' in overrides ? overrides.hostId : 'local'
          },
          scope: {
            path: '/work/repo',
            connectionId: null,
            repo: { path: '/work/repo', connectionId: null },
            folderWorkspace: null
          }
        }
      )
  const updateSettings = vi.fn()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the test fills in only the two runtime members the preview reads.
  const runtime = {
    requireStore: () => ({ getSettings: () => settings, updateSettings }),
    resolveManagedTerminalWorkspaceTarget: resolveTarget
  } as unknown as ProfilePreflightRuntime
  const runPreflight = vi.fn().mockResolvedValue([finding])
  return { runtime, runPreflight, resolveTarget }
}

const request = { workspaceId: 'wt-1', profileId: 'worker' }

describe('previewProfileFromMap', () => {
  it('runs the preflight for the catalog profile in the workspace folder', async () => {
    const { runtime, runPreflight, resolveTarget } = setup()
    await expect(previewProfileFromMap(runtime, request, runPreflight)).resolves.toEqual({
      status: 'checked',
      findings: [finding]
    })
    expect(resolveTarget).toHaveBeenCalledWith('id:wt-1', undefined, false)
    expect(runPreflight).toHaveBeenCalledWith({
      profile: expect.objectContaining({ id: 'worker' }),
      cwd: '/work/repo'
    })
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
