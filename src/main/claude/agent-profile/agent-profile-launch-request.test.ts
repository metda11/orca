import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  readProfilePaneBindings,
  readProfileRuns
} from '../../claude-usage/loadout/profile-run-registry'
import { resolveAgentProfileLaunchRequest } from './agent-profile-launch-request'

vi.mock('../configuration/claude-sideload-policy', () => ({
  readClaudeSideloadDisabled: () => Promise.resolve(false)
}))

let root: string | null = null
afterEach(async () => {
  if (root) {
    await rm(root, { recursive: true, force: true })
    root = null
  }
})

const planOnly = { id: 'plan-only', name: 'Plan only' }
const paneKey = 'tab-1:6f1c1f9e-6a0e-4d6b-9a57-0c6c3f4f2b11'

async function resolve(extra: { paneKey?: string } = {}) {
  root = await mkdtemp(join(tmpdir(), 'orca-launch-request-'))
  await resolveAgentProfileLaunchRequest({
    profileId: planOnly.id,
    agentId: 'claude',
    repo: { path: root, connectionId: null },
    cwd: root,
    settings: { agentProfiles: [planOnly] },
    userDataDir: root,
    ...extra
  })
  return root
}

describe('resolveAgentProfileLaunchRequest', () => {
  it('records the run on the pane it starts in, so the pane header names the profile', async () => {
    const dir = await resolve({ paneKey })

    const [run] = await readProfileRuns(dir)
    expect(run).toMatchObject({ profileId: 'plan-only', paneKey })
    await expect(readProfilePaneBindings(dir)).resolves.toEqual({
      [paneKey]: expect.objectContaining({ profileId: 'plan-only', profileName: 'Plan only' })
    })
  })

  it('records a run without a pane when the caller names none (automation runs)', async () => {
    const dir = await resolve()

    const [run] = await readProfileRuns(dir)
    expect(run.profileId).toBe('plan-only')
    expect(run).not.toHaveProperty('paneKey')
  })
})
