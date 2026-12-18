import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { isSafeAgentProfileId } from '../../../shared/agent-profile/claude-profile-files'
import { claudeAgentFromArgs } from '../../../shared/agent-profile/agent-profile-preflight'
import { findClaudeAgentProfile } from '../../../shared/agent-profile/claude-profile-startup-args'
import type { AgentProfilePreflightFinding } from '../../../shared/agent-profile/agent-profile-preflight'
import { runClaudeProfilePreflight } from './agent-profile-preflight'
import { buildAgentProfileCatalog } from './agent-profile-catalog-service'
import { isFullTrustUIRenderer } from '../../ipc/ui'
import type { FullTrustRendererSender } from '../../ipc/renderer-requests/main-renderer-sender-trust'

type PreflightSettings =
  | Pick<
      GlobalSettings,
      'agentProfiles' | 'agentProfileCentralDir' | 'agentProfileDefaultBaselines'
    >
  | undefined

/** IPC entry for app:preflightAgentProfile: only Orca's own UI renderer may ask (like the catalog handlers). */
export function answerAgentProfilePreflightIpc(
  event: { sender: FullTrustRendererSender },
  request: unknown,
  settings: PreflightSettings
): Promise<AgentProfilePreflightFinding[]> {
  if (!isFullTrustUIRenderer(event.sender)) {
    return Promise.reject(new Error('Access denied: unauthorized sender'))
  }
  return answerAgentProfilePreflight(request, settings)
}

/** The picker's question: what would stop this profile from starting here? Input comes from the renderer, so it is checked. */
export async function answerAgentProfilePreflight(
  request: unknown,
  settings: PreflightSettings
): Promise<AgentProfilePreflightFinding[]> {
  if (!request || typeof request !== 'object' || !('profileId' in request)) {
    return []
  }
  const { profileId } = request
  const cwd = 'cwd' in request ? request.cwd : undefined
  const agentArgs = 'agentArgs' in request ? request.agentArgs : undefined
  if (typeof profileId !== 'string' || !isSafeAgentProfileId(profileId)) {
    return []
  }
  // Why the catalog: a central profile is not in settings, but a start may name it (as spawn does).
  const profile = findClaudeAgentProfile(
    settings
      ? (await buildAgentProfileCatalog(settings)).entries.map((entry) => entry.profile)
      : [],
    profileId
  )
  const agentName = claudeAgentFromArgs(typeof agentArgs === 'string' ? agentArgs : undefined)
  return runClaudeProfilePreflight({
    profile,
    cwd: typeof cwd === 'string' && cwd ? cwd : null,
    ...(agentName ? { agentName } : {})
  })
}
