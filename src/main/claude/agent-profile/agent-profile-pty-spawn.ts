import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { ProjectExecutionRuntimeResolution } from '../../../shared/execution-host/project-execution-runtime'
import type { LocalPtySettings } from '../../workspaces/execution-host/local-project-runtime-pty-options'
import type { AgentLaunchRuntime } from '../../../shared/agent-launch/startup/agent-launch-runtime'
import type { LocalWindowsTerminalRuntimeOptions } from '../../../shared/shell/launch/local-windows-terminal-runtime'
import {
  loadAgentProfileCatalog,
  type AgentProfileSettingsStore
} from './agent-profile-catalog-service'
import { assertAgentProfileHostIsLocal } from './agent-profile-host-check'
import { resolveAgentProfileSpawnRuntime } from './agent-profile-spawn-runtime'
import {
  detachAgentProfileFromPane,
  prepareAgentProfileForPtySpawn
} from './agent-profile-spawn-preparation'

/**
 * The profile step of a window's `pty:spawn` (`runPtyIpcSpawn`): write a profile start's files and
 * bind its run to the pane, or release the pane a plain start took over. Throws
 * `AgentProfileLaunchError` before the PTY starts when the profile cannot apply, so no path starts
 * Claude without the profile it asked for. Returns the PTY options it checked, which the preflight
 * must spawn with (#143); undefined for a start without a profile.
 */
export async function applyAgentProfileToPtySpawn(args: {
  /** Taken from the spawn env by `takeAgentProfileSpawnEnv`; undefined is a start without a profile. */
  profileId: string | undefined
  spawn: {
    connectionId?: string | null
    cwd?: string
    shellOverride?: string
    projectRuntime?: ProjectExecutionRuntimeResolution
  }
  paneKey: string | null
  /** A planned launch's runtime; the preflight spawns its PTY with it. */
  plannedRuntime?: AgentLaunchRuntime
  deps: {
    store?: AgentProfileSettingsStore
    getSettings?: () => Pick<GlobalSettings, 'agentProfiles'> & LocalPtySettings
  }
}): Promise<LocalWindowsTerminalRuntimeOptions | undefined> {
  if (args.profileId === undefined) {
    detachAgentProfileFromPane(args.paneKey)
    return undefined
  }
  const { deps, spawn } = args
  let checkedPty: LocalWindowsTerminalRuntimeOptions | undefined
  // Why: the renderer only sees a `\\wsl$` path; a WSL shell on a Windows path would get Windows
  // profile paths. Same check as main's own starts, before any profile file is written (#122).
  // A remote spawn is refused by the preparation; this machine's shell settings do not describe it.
  if (!spawn.connectionId) {
    const runtime = resolveAgentProfileSpawnRuntime({
      spawn,
      settings: deps.getSettings?.(),
      ...(args.plannedRuntime ? { planned: args.plannedRuntime } : {})
    })
    // Why thrown here: the preflight resolves the same runtime and fails the spawn with this error;
    // failing first keeps the files and the pane's run record (its chip) from a PTY that never starts.
    if (runtime instanceof Error) {
      throw runtime
    }
    assertAgentProfileHostIsLocal({ cwd: spawn.cwd, runtime })
    checkedPty = runtime.pty
  }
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
  return checkedPty
}
