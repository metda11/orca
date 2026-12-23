import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { Repo } from '../../../shared/repository/repo-types'
import { repoIsRemote } from '../../../shared/agent-launch/startup/agent-launch-remote'
import { isWslUncPath } from '../../../shared/file-access/wsl-paths'
import {
  AgentProfileLaunchError,
  type AgentProfileLaunchRequest
} from '../../../shared/agent-profile/claude-profile-startup-args'
import type { AgentLaunchRuntime } from '../../../shared/agent-launch/startup/agent-launch-runtime'
import { buildAgentProfileCatalog } from './agent-profile-catalog-service'
import { assertAgentProfileHostIsLocal } from './agent-profile-host-check'
import { prepareAgentProfileForPtySpawn } from './agent-profile-spawn-preparation'

/**
 * Writes the profile files for one start and names them for the startup plan. Throws
 * `AgentProfileLaunchError` for anything the profile cannot start on, so no caller can start
 * the agent without the profile. Shared by automation runs and the start from the profile map.
 */
export async function resolveAgentProfileLaunchRequest(args: {
  profileId: string
  agentId: string
  repo: Pick<Repo, 'connectionId' | 'executionHostId' | 'path'>
  cwd: string
  /** Local profiles plus the central folder; a central profile is not in `agentProfiles`. */
  settings:
    | Pick<
        GlobalSettings,
        'agentProfiles' | 'agentProfileCentralDir' | 'agentProfileDefaultBaselines'
      >
    | undefined
  userDataDir?: string
  /** The pane the agent will start in; its run record names it, so the header chip and the session binding find the run. */
  paneKey?: string
  /**
   * The runtime the terminal will start Claude in (`resolveAgentProfileLaunchRuntime`). Why here:
   * a WSL shell on a Windows path is refused before any profile file or run record is written (#129).
   */
  launchRuntime: () => AgentLaunchRuntime | Error
}): Promise<AgentProfileLaunchRequest> {
  const { profileId, repo, cwd } = args
  const rootDir = args.userDataDir ?? join(getAppEnvironment().getPath('userData'))
  if (args.agentId !== 'claude') {
    throw new AgentProfileLaunchError('agent_profile_agent_unsupported')
  }
  if (repoIsRemote(repo) || isWslUncPath(cwd) || isWslUncPath(repo.path)) {
    throw new AgentProfileLaunchError('agent_profile_host_unsupported')
  }
  assertAgentProfileHostIsLocal({ cwd, runtime: args.launchRuntime() })
  // Why the catalog: a read-only team profile lives in the central folder, not in settings.
  const catalog = await buildAgentProfileCatalog(args.settings ?? {})
  const profile = await prepareAgentProfileForPtySpawn({
    profileId,
    cwd,
    ...(args.paneKey ? { paneKey: args.paneKey } : {}),
    settings: { agentProfiles: catalog.entries.map((entry) => entry.profile) },
    userDataDir: rootDir
  })
  // The startup plan reads settings.agentProfiles only; the resolved profile covers a central one.
  return { id: profileId, rootDir, profile }
}
