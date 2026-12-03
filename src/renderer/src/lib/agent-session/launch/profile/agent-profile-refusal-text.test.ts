import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import deCatalog from '@/i18n/locales/de.json'
import { i18n } from '@/i18n/i18n'
import { AGENT_PROFILE_REFUSAL_MESSAGES } from '../../../../../../shared/agent-profile/agent-profile-refusal-copy'
import type { AgentProfileLaunchError } from '../../../../../../shared/agent-profile/claude-profile-startup-args'
import { resolveAgentProfileLaunchRequest } from './agent-profile-launch-request'
import {
  agentProfileChatRefusalText,
  agentProfilePromptWaitRefusalText,
  agentProfileRefusalText
} from './agent-profile-refusal-text'

vi.mock('./agent-profile-root', () => ({ readAgentProfileRoot: () => '/data' }))

const CODES = Object.keys(AGENT_PROFILE_REFUSAL_MESSAGES) as AgentProfileLaunchError['code'][]

// The real German catalog, so the test pins what the picker and the start toast show (#104).
beforeAll(() => {
  i18n.addResourceBundle('de', 'translation', deCatalog, true, true)
})

afterAll(() => {
  i18n.removeResourceBundle('de', 'translation')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

function refusal(args: Partial<Parameters<typeof resolveAgentProfileLaunchRequest>[0]>): string {
  const resolved = resolveAgentProfileLaunchRequest({
    agent: 'claude',
    profileId: 'p1',
    profiles: [{ id: 'p1', name: 'Review' }],
    hostIsLocal: true,
    ...args
  })
  if (resolved.ok) {
    throw new Error('the start was not refused')
  }
  return resolved.message
}

function refusalsOfEveryPickerPath(): string[] {
  return [
    refusal({ agent: 'codex' }),
    refusal({ hostIsLocal: false }),
    refusal({ profileId: '../escape' }),
    refusal({ profileId: 'gone' }),
    refusal({ profiles: [{ id: 'p1', name: 'Review', accountId: 'acc-1' }] })
  ]
}

describe('a refused profile start without findings', () => {
  it('reads German in a German UI, in the picker and on a terminal start', async () => {
    await i18n.changeLanguage('de')
    expect(refusalsOfEveryPickerPath()).toEqual([
      'Agent-Profile gelten nur für Claude.',
      'Agent-Profile starten nur auf diesem Computer, nicht auf einem Remote-Host, in WSL oder im Web-Client.',
      'Die ID des Agent-Profils ist ungültig.',
      'Das Agent-Profil gibt es nicht mehr.',
      'Agent-Profile mit einem Claude-Konto können noch nicht starten.'
    ])
    expect(agentProfileRefusalText('agent_profile_preflight_failed')).toBe(
      'Das Agent-Profil hat die Vorabprüfung nicht bestanden.'
    )
    expect(agentProfileChatRefusalText()).toBe('Agent-Profile starten nur in einem Terminal.')
    expect(agentProfilePromptWaitRefusalText()).toBe(
      'Agent-Profile können nicht mit einem Prompt starten, der auf den Agenten wartet.'
    )
  })

  it('has a German text for every refusal code', async () => {
    await i18n.changeLanguage('de')
    for (const code of CODES) {
      expect(agentProfileRefusalText(code)).not.toBe(AGENT_PROFILE_REFUSAL_MESSAGES[code])
    }
  })

  it('reads in English the words automation run records keep', () => {
    expect(refusalsOfEveryPickerPath()).toEqual([
      AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_agent_unsupported,
      AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_host_unsupported,
      AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_id_invalid,
      AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_unknown,
      AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_account_unsupported
    ])
    for (const code of CODES) {
      expect(agentProfileRefusalText(code)).toBe(AGENT_PROFILE_REFUSAL_MESSAGES[code])
    }
    expect(agentProfileChatRefusalText()).toBe('Agent profiles only start in a terminal.')
    expect(agentProfilePromptWaitRefusalText()).toBe(
      'Agent profiles cannot start with a prompt that waits for the agent.'
    )
  })

  it('takes the picker’s own translate, so its line follows the language it renders in', () => {
    const t = vi.fn((key: string) => `«${key}»`)
    expect(agentProfileRefusalText('agent_profile_unknown', t)).toBe(
      '«agentProfile.refusal.unknown»'
    )
  })
})
