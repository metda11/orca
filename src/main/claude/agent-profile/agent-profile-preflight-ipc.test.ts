import { beforeEach, describe, expect, it, vi } from 'vitest'

const trust = vi.hoisted(() => ({ trusted: false }))
vi.mock('../../ipc/ui', () => ({ isFullTrustUIRenderer: () => trust.trusted }))
vi.mock('../configuration/claude-sideload-policy', () => ({
  isClaudeSideloadingRefused: () => Promise.resolve(false)
}))

import { answerAgentProfilePreflightIpc } from './agent-profile-preflight-request'

const sender = {
  id: 7,
  isDestroyed: () => false,
  getType: () => 'window' as const,
  getURL: () => 'https://attacker.example/'
}

describe('answerAgentProfilePreflightIpc', () => {
  beforeEach(() => {
    trust.trusted = false
  })

  it('refuses a renderer that is not the Orca UI', async () => {
    await expect(
      answerAgentProfilePreflightIpc({ sender }, { profileId: 'x' }, { agentProfiles: [] })
    ).rejects.toThrow('Access denied: unauthorized sender')
  })

  it('answers the trusted UI renderer', async () => {
    trust.trusted = true
    await expect(
      answerAgentProfilePreflightIpc({ sender }, { notAProfile: true }, { agentProfiles: [] })
    ).resolves.toEqual([])
  })
})
