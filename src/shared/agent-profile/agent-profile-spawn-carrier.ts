import {
  AgentProfileLaunchError,
  type AgentProfileLaunchRequest
} from './claude-profile-startup-args'

/**
 * Reserved env key that carries a profile start's id from the window's tab start to main's PTY spawn.
 * Why env: upstream already carries `env` whole from the tab's startup to `pty:spawn`, so the fork
 * needs no field of its own in the upstream files in between. `ORCA_` keeps plugins from setting
 * it (plugin hook env refuses that prefix); `FORK` keeps it clear of upstream names.
 * Main takes it out before anything else reads the spawn, so the agent process never sees it.
 */
export const AGENT_PROFILE_SPAWN_ENV = 'ORCA_FORK_AGENT_PROFILE_ID'

type SpawnEnv = Readonly<Record<string, string>> | undefined

/** The tab startup's env with the profile marker added, or nothing to spread without a profile. */
export function withAgentProfileSpawnEnv(
  env: SpawnEnv,
  request: Pick<AgentProfileLaunchRequest, 'id'> | undefined
): { env?: Record<string, string> } {
  return request ? { env: { ...env, [AGENT_PROFILE_SPAWN_ENV]: request.id } } : {}
}

/** Only the marker of a startup env, so a pane's later spawns in the same session keep it. */
export function agentProfileSpawnEnvOf(env: SpawnEnv): Record<string, string> {
  return env && AGENT_PROFILE_SPAWN_ENV in env
    ? { [AGENT_PROFILE_SPAWN_ENV]: env[AGENT_PROFILE_SPAWN_ENV] }
    : {}
}

/**
 * Split the marker off a spawn request without touching the caller's object. Presence decides, so
 * an empty id still reaches the profile checks (and is refused there) instead of starting plainly.
 */
export function takeAgentProfileSpawnEnv<T extends { env?: Record<string, string> }>(
  request: T
): { profileId: string | undefined; request: T } {
  const env = request.env
  if (!env || !(AGENT_PROFILE_SPAWN_ENV in env)) {
    return { profileId: undefined, request }
  }
  const { [AGENT_PROFILE_SPAWN_ENV]: profileId, ...rest } = env
  // Not coerced: main's preparation checks the type itself and refuses anything but a safe id.
  return { profileId, request: { ...request, env: rest } }
}

/**
 * Tripwire for a create that would hand the marker to the agent unread: only the window spawn reads it.
 * Reaching this means a profile start lost its path to `pty:spawn` (for example after an upstream
 * change to which tabs spawn in the window), so it fails loudly instead of starting without files.
 */
export function assertNoUnreadAgentProfileSpawnEnv(env: SpawnEnv): void {
  if (env && AGENT_PROFILE_SPAWN_ENV in env) {
    throw new AgentProfileLaunchError('agent_profile_host_unsupported')
  }
}
