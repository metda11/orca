import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import {
  AgentProfileLaunchError,
  findClaudeAgentProfile,
  type AgentProfileLaunchRequest
} from '../../../../../../shared/agent-profile/claude-profile-startup-args'
import { isSafeAgentProfileId } from '../../../../../../shared/agent-profile/claude-profile-files'
import type { ClaudeAgentProfile } from '../../../../../../shared/agent-profile/agent-profile-types'
import { readAgentProfileRoot } from './agent-profile-root'
import { agentProfileRefusalText } from './agent-profile-refusal-text'

export type AgentProfileLaunchResolution =
  | { ok: true; request: AgentProfileLaunchRequest }
  /** `message` in the UI language; the picker words `code` with its own `t`. */
  | { ok: false; code: AgentProfileLaunchError['code']; message: string }

/** Decide before a tab opens whether a profile start can be honoured; a refusal beats a start without it. */
export function resolveAgentProfileLaunchRequest(args: {
  agent: TuiAgent
  profileId: string
  profiles: readonly ClaudeAgentProfile[] | undefined
  /** Remote, WSL or web-hosted: anywhere main's userData is not what the agent reads. */
  hostIsLocal: boolean
}): AgentProfileLaunchResolution {
  const refuse = (code: AgentProfileLaunchError['code']): AgentProfileLaunchResolution => ({
    ok: false,
    code,
    message: agentProfileRefusalText(code)
  })
  if (args.agent !== 'claude') {
    return refuse('agent_profile_agent_unsupported')
  }
  const rootDir = readAgentProfileRoot()
  if (!args.hostIsLocal || !rootDir) {
    return refuse('agent_profile_host_unsupported')
  }
  if (!isSafeAgentProfileId(args.profileId)) {
    return refuse('agent_profile_id_invalid')
  }
  try {
    if (findClaudeAgentProfile(args.profiles, args.profileId).accountId) {
      return refuse('agent_profile_account_unsupported')
    }
  } catch (error) {
    return refuse(error instanceof AgentProfileLaunchError ? error.code : 'agent_profile_unknown')
  }
  return { ok: true, request: { id: args.profileId, rootDir } }
}
