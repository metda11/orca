import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import {
  loadAgentProfileCatalog,
  type AgentProfileSettingsStore
} from './agent-profile-catalog-service'
import {
  detachAgentProfileFromPane,
  prepareAgentProfileForPtySpawn
} from './agent-profile-spawn-preparation'

/**
 * The profile step of a window's `pty:spawn` (`runPtyIpcSpawn`): write a profile start's files and
 * bind its run to the pane, or release the pane a plain start took over. Throws
 * `AgentProfileLaunchError` before the PTY starts when the profile cannot apply, so no path starts
 * Claude without the profile it asked for.
 */
export async function applyAgentProfileToPtySpawn(args: {
  /** Taken from the spawn env by `takeAgentProfileSpawnEnv`; undefined is a start without a profile. */
  profileId: string | undefined
  spawn: { connectionId?: string | null; cwd?: string }
  paneKey: string | null
  deps: {
    store?: AgentProfileSettingsStore
    getSettings?: () => Pick<GlobalSettings, 'agentProfiles'>
  }
}): Promise<void> {
  if (args.profileId === undefined) {
    detachAgentProfileFromPane(args.paneKey)
    return
  }
  const { deps } = args
  await prepareAgentProfileForPtySpawn({
    profileId: args.profileId,
    connectionId: args.spawn.connectionId,
    cwd: args.spawn.cwd,
    paneKey: args.paneKey,
    // Why the catalog: a central profile is not in settings, but a start may name it.
    settings: deps.store
      ? {
          agentProfiles: (await loadAgentProfileCatalog(deps.store)).entries.map(
            (entry) => entry.profile
          )
        }
      : deps.getSettings?.()
  })
}
