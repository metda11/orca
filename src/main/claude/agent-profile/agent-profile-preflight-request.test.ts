import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { answerAgentProfilePreflight } from './agent-profile-preflight-request'

vi.mock('../configuration/claude-sideload-policy', () => ({
  readClaudeSideloadDisabled: () => Promise.resolve(false)
}))

let base: string
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'orca-preflight-request-'))
})
afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('answerAgentProfilePreflight', () => {
  it('checks a profile that only lives in the central folder', async () => {
    const central = join(base, 'central')
    await mkdir(central)
    await writeFile(
      join(central, 'team.json'),
      JSON.stringify({ id: 'team', name: 'Team', pluginDirs: [join(base, 'nope')] }),
      'utf8'
    )
    const findings = await answerAgentProfilePreflight(
      { profileId: 'team' },
      { agentProfiles: [], agentProfileCentralDir: central }
    )
    expect(findings).toEqual([
      expect.objectContaining({ code: 'plugin_dir_missing', severity: 'error' })
    ])
  })

  it('still refuses an id that is in neither place', async () => {
    await expect(
      answerAgentProfilePreflight({ profileId: 'ghost' }, { agentProfiles: [] })
    ).rejects.toThrow('agent_profile_unknown')
  })
})
