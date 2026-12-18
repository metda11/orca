import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { AgentProfileLaunchError } from '../../../../../../shared/agent-profile/claude-profile-startup-args'
import { AGENT_PROFILE_REFUSAL_MESSAGES } from '../../../../../../shared/agent-profile/agent-profile-refusal-copy'

/**
 * A refused profile start without findings, in the UI language: the picker's error line and the
 * toast of a terminal start. Automation runs keep the English copy (agent-profile-refusal-copy.ts)
 * for their run records. Pass the picker's `t` so the line follows a language switch.
 */
export function agentProfileRefusalText(
  code: AgentProfileLaunchError['code'],
  t: Translate = translate
): string {
  switch (code) {
    case 'agent_profile_agent_unsupported':
      return t('agentProfile.refusal.agentUnsupported', 'Agent profiles only apply to Claude.')
    case 'agent_profile_host_unsupported':
      return t(
        'agentProfile.refusal.hostUnsupported',
        'Agent profiles only start on this computer, not on a remote host, WSL or the web client.'
      )
    case 'agent_profile_unknown':
      return t('agentProfile.refusal.unknown', 'The agent profile no longer exists.')
    case 'agent_profile_account_unsupported':
      return t(
        'agentProfile.refusal.accountUnsupported',
        'Agent profiles with a Claude account cannot start yet.'
      )
    case 'agent_profile_id_invalid':
      return t('agentProfile.refusal.idInvalid', 'The agent profile id is invalid.')
    case 'agent_profile_preflight_failed':
      return t(
        'agentProfile.refusal.preflightFailed',
        'The agent profile failed its preflight check.'
      )
  }
}

/**
 * A refusal main sent as its bare code, in the UI language; undefined for any other text. Why:
 * main refuses a start whose tab is already open at `pty:spawn` (#140) and knows no renderer
 * language, so its `AgentProfileLaunchError` carries only the code (findings stay main's words).
 */
export function agentProfileRefusalTextForMessage(
  message: string,
  t: Translate = translate
): string | undefined {
  return Object.hasOwn(AGENT_PROFILE_REFUSAL_MESSAGES, message)
    ? agentProfileRefusalText(message as AgentProfileLaunchError['code'], t)
    : undefined
}

/** A terminal start that would open a chat: a profile only applies to a terminal. */
export function agentProfileChatRefusalText(): string {
  return translate('agentProfile.refusal.chatOnly', 'Agent profiles only start in a terminal.')
}

/** A prompt that waits for the agent starts through the host route, which carries no profile. */
export function agentProfilePromptWaitRefusalText(): string {
  return translate(
    'agentProfile.refusal.promptWait',
    'Agent profiles cannot start with a prompt that waits for the agent.'
  )
}
