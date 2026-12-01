import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import type { AgentProfilePreflightFinding } from '../../../shared/agent-profile/agent-profile-preflight'
import { classifyProfileHost } from '../../../shared/agent-profile/universe/profile-host'
import type { ProfilePreflightAnswer } from '../../../shared/agent-profile/universe/profile-preflight-answer'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { loadAgentProfileCatalog } from './agent-profile-catalog-service'
import { resolveMapWorkspace } from './agent-profile-map-start'
import { runClaudeProfilePreflight } from './agent-profile-preflight'
import { agentProfileSettingsStoreOf } from './agent-profile-runtime-store'

export type ProfilePreflightRuntime = Pick<
  OrcaRuntimeService,
  'requireStore' | 'resolveManagedTerminalWorkspaceTarget'
>

type RunPreflight = (args: {
  profile: ClaudeAgentProfile
  cwd: string | null
}) => Promise<AgentProfilePreflightFinding[]>

/**
 * What a start from the map would find wrong, asked before the press. The same check the start
 * runs (`prepareAgentProfileForPtySpawn`: profile and workspace folder, no `--agent`), but it
 * writes nothing and starts nothing. The start still checks again: this is only a preview.
 */
export async function previewProfileFromMap(
  runtime: ProfilePreflightRuntime,
  request: { workspaceId: string; profileId: string },
  runPreflight: RunPreflight = runClaudeProfilePreflight
): Promise<ProfilePreflightAnswer> {
  const store = agentProfileSettingsStoreOf(runtime.requireStore())
  if (!store) {
    throw new Error('The agent profile store is not available on this host.')
  }
  const workspace = await resolveMapWorkspace(runtime, request.workspaceId)
  if (!workspace) {
    return { status: 'skipped', reason: 'no_workspace' }
  }
  if (classifyProfileHost({ path: workspace.scope.path, hostId: workspace.hostId }) !== 'local') {
    return { status: 'skipped', reason: 'host_unsupported' }
  }
  const catalog = await loadAgentProfileCatalog(store)
  const profile = catalog.entries.find((item) => item.profile.id === request.profileId)?.profile
  if (!profile) {
    return { status: 'skipped', reason: 'unknown' }
  }
  return {
    status: 'checked',
    findings: await runPreflight({ profile, cwd: workspace.scope.path })
  }
}
