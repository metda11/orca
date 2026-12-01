import { describe, expect, it, vi } from 'vitest'
import { createUniverseRequests, type UniverseRequestDeps } from './universe-requests'

const WORKSPACE_ID = 'repo-id::/work/secret-folder'

function deps(overrides: Partial<UniverseRequestDeps> = {}): UniverseRequestDeps {
  return {
    loadSnapshot: async () => ({
      ok: true,
      catalog: { entries: [], takenIds: [] },
      weights: {
        status: 'ready',
        reading: {
          inventory: { plugins: [], workspaceMcpServers: [] },
          measurements: {},
          pending: [],
          failed: []
        },
        target: { params: { cwd: '/work/secret-folder' } }
      },
      workspace: { id: WORKSPACE_ID, name: 'repo', path: '/work/secret-folder', hostId: 'local' }
    }),
    focusedWorkspaceId: async () => WORKSPACE_ID,
    fingerprintOf: (id) => `fp:${id.length}:${id.slice(0, 4)}`,
    callRuntime: async () => ({ ok: true }),
    failureOf: () => ({ kind: 'failed' }),
    openEditorPanel: async () => true,
    announceEditorTarget: () => {},
    takeHostEditorTarget: async () => null,
    ...overrides
  }
}

const startRequest = (d: UniverseRequestDeps) => ({
  profileId: 'p',
  expectedDigest: 'a'.repeat(64),
  fingerprint: d.fingerprintOf(WORKSPACE_ID)
})

describe('createUniverseRequests', () => {
  it('never hands the panel the raw workspace id or folder', async () => {
    const answer = await createUniverseRequests(deps()).read()
    expect(answer.ok).toBe(true)
    const text = JSON.stringify(answer)
    expect(text).not.toContain(WORKSPACE_ID)
    expect(text).not.toContain('secret-folder')
    expect(text).toContain('"label":"repo"')
  })

  it('passes a failed snapshot on as the answer', async () => {
    const requests = createUniverseRequests(
      deps({ loadSnapshot: async () => ({ ok: false, error: { kind: 'timeout' } }) })
    )
    await expect(requests.read()).resolves.toEqual({ ok: false, error: { kind: 'timeout' } })
  })

  it('starts through main with the focused workspace and the digest the map showed', async () => {
    const callRuntime = vi.fn().mockResolvedValue({ ok: true })
    const d = deps({ callRuntime })
    await expect(createUniverseRequests(d).start(startRequest(d))).resolves.toEqual({ ok: true })
    expect(callRuntime).toHaveBeenCalledWith(
      'claudePlugins.profileStart',
      { workspaceId: WORKSPACE_ID, profileId: 'p', expectedDigest: 'a'.repeat(64) },
      expect.any(Number)
    )
  })

  it('does not start in another workspace than the one the map was drawn for', async () => {
    const callRuntime = vi.fn()
    const d = deps({ callRuntime, focusedWorkspaceId: async () => 'other-id::/elsewhere' })
    const answer = await createUniverseRequests(d).start({
      ...startRequest(d),
      fingerprint: d.fingerprintOf(WORKSPACE_ID)
    })
    expect(answer).toMatchObject({ ok: false, code: 'workspace_changed' })
    expect(callRuntime).not.toHaveBeenCalled()
  })

  it('refuses a start without a focused workspace', async () => {
    const callRuntime = vi.fn()
    const d = deps({ callRuntime, focusedWorkspaceId: async () => null })
    await expect(createUniverseRequests(d).start(startRequest(d))).resolves.toMatchObject({
      ok: false,
      code: 'no_workspace'
    })
    expect(callRuntime).not.toHaveBeenCalled()
  })

  it('ignores a second press on a profile that is already starting, and allows a retry after', async () => {
    let finish: (value: unknown) => void = () => {}
    const callRuntime = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockResolvedValue({ ok: true })
    const d = deps({ callRuntime })
    const requests = createUniverseRequests(d)
    const first = requests.start(startRequest(d))
    await vi.waitFor(() => expect(callRuntime).toHaveBeenCalledTimes(1))
    await expect(requests.start(startRequest(d))).resolves.toMatchObject({
      code: 'start_in_progress'
    })
    expect(callRuntime).toHaveBeenCalledTimes(1)
    finish({ ok: true })
    await first
    await expect(requests.start(startRequest(d))).resolves.toEqual({ ok: true })
  })

  it('answers with a value when the runtime fails or sends rubbish', async () => {
    const d = deps({
      callRuntime: vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('nope'),
      failureOf: () => ({ kind: 'runtime_unavailable' })
    })
    const requests = createUniverseRequests(d)
    await expect(requests.start(startRequest(d))).resolves.toMatchObject({
      code: 'runtime_failed',
      error: { kind: 'runtime_unavailable' }
    })
    await expect(requests.start(startRequest(d))).resolves.toMatchObject({
      code: 'runtime_failed',
      error: { kind: 'failed' }
    })
  })

  it('hands a waiting editor target out once, and announces it to an open editor', async () => {
    const announceEditorTarget = vi.fn()
    const requests = createUniverseRequests(deps({ announceEditorTarget }))
    await expect(requests.takeEditorTarget()).resolves.toEqual({ profileId: null })
    await expect(requests.openEditor({ profileId: 'p' })).resolves.toEqual({
      ok: true,
      opened: true
    })
    expect(announceEditorTarget).toHaveBeenCalledWith('p')
    await expect(requests.takeEditorTarget()).resolves.toEqual({ profileId: 'p' })
    await expect(requests.takeEditorTarget()).resolves.toEqual({ profileId: null })
  })

  it('still leaves the target waiting when the editor panel cannot be shown', async () => {
    const requests = createUniverseRequests(
      deps({
        openEditorPanel: async () => {
          throw new Error('no window')
        }
      })
    )
    await expect(requests.openEditor({ profileId: 'p' })).resolves.toEqual({
      ok: true,
      opened: false
    })
    await expect(requests.takeEditorTarget()).resolves.toEqual({ profileId: 'p' })
  })

  it('hands out the start picker target Orca keeps when the map has none', async () => {
    const takeHostEditorTarget = vi.fn(async () => 'picked')
    const requests = createUniverseRequests(deps({ takeHostEditorTarget }))
    await expect(requests.takeEditorTarget()).resolves.toEqual({ profileId: 'picked' })
    expect(takeHostEditorTarget).toHaveBeenCalledTimes(1)
  })

  it('prefers the map target but still drains the host one, so it cannot surface later', async () => {
    const takeHostEditorTarget = vi.fn(async () => 'picked')
    const requests = createUniverseRequests(deps({ takeHostEditorTarget }))
    await requests.openEditor({ profileId: 'from-map' })
    await expect(requests.takeEditorTarget()).resolves.toEqual({ profileId: 'from-map' })
    expect(takeHostEditorTarget).toHaveBeenCalledTimes(1)
  })

  it('answers no target when Orca cannot be asked', async () => {
    const requests = createUniverseRequests(
      deps({
        takeHostEditorTarget: async () => {
          throw new Error('runtime down')
        }
      })
    )
    await expect(requests.takeEditorTarget()).resolves.toEqual({ profileId: null })
  })

  it('passes the central folder warnings on to the map', async () => {
    const warnings = [{ code: 'central_profile_invalid' as const, file: 'bad.json' }]
    const requests = createUniverseRequests(
      deps({
        loadSnapshot: async () => {
          const base = await deps().loadSnapshot()
          return base.ok ? { ...base, catalog: { ...base.catalog, warnings } } : base
        }
      })
    )
    const answer = await requests.read()
    expect(answer.ok && answer.view.warnings).toEqual(warnings)
  })

  it('shows no warnings when an older main sends none', async () => {
    const answer = await createUniverseRequests(deps()).read()
    expect(answer.ok && answer.view.warnings).toEqual([])
  })
})

describe('createUniverseRequests preflight', () => {
  const finding = {
    code: 'plugin_missing',
    severity: 'error',
    message: 'Plugin a@m is not installed.',
    subject: 'a@m'
  }
  const preflightRequest = (d: UniverseRequestDeps) => ({
    profileId: 'p',
    fingerprint: d.fingerprintOf(WORKSPACE_ID)
  })

  it('asks main with the focused workspace and passes the findings on', async () => {
    const callRuntime = vi.fn().mockResolvedValue({ status: 'checked', findings: [finding] })
    const d = deps({ callRuntime })
    await expect(createUniverseRequests(d).preflight(preflightRequest(d))).resolves.toEqual({
      status: 'checked',
      findings: [finding]
    })
    expect(callRuntime).toHaveBeenCalledWith(
      'claudePlugins.profilePreflight',
      { workspaceId: WORKSPACE_ID, profileId: 'p' },
      expect.any(Number)
    )
  })

  it('does not ask main for another workspace than the map was drawn for', async () => {
    const callRuntime = vi.fn()
    const d = deps({ callRuntime })
    const answer = await createUniverseRequests(d).preflight({ profileId: 'p', fingerprint: 'old' })
    expect(answer).toEqual({ status: 'skipped', reason: 'workspace_changed' })
    expect(callRuntime).not.toHaveBeenCalled()
  })

  it('skips without a focused workspace', async () => {
    const d = deps({ focusedWorkspaceId: async () => null })
    await expect(createUniverseRequests(d).preflight(preflightRequest(d))).resolves.toEqual({
      status: 'skipped',
      reason: 'no_workspace'
    })
  })

  it('answers unavailable, never checked, when main fails or sends rubbish', async () => {
    const failing = deps({
      callRuntime: async () => {
        throw new Error('method_not_found')
      },
      failureOf: () => ({ kind: 'refused', detail: 'method_not_found' })
    })
    await expect(
      createUniverseRequests(failing).preflight(preflightRequest(failing))
    ).resolves.toEqual({
      status: 'unavailable',
      error: { kind: 'refused', detail: 'method_not_found' }
    })
    for (const rubbish of [
      { ok: true },
      { status: 'checked' },
      { status: 'checked', findings: [{ code: 'x' }] },
      { status: 'skipped', reason: 'whatever' }
    ]) {
      const d = deps({ callRuntime: async () => rubbish })
      await expect(createUniverseRequests(d).preflight(preflightRequest(d))).resolves.toEqual({
        status: 'unavailable',
        error: { kind: 'failed' }
      })
    }
  })
})
