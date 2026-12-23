import type { AgentLaunchRuntime } from '../../../shared/agent-launch/startup/agent-launch-runtime'
import { agentProfileRuntimeRunsElsewhere } from '../../../shared/agent-profile/agent-profile-local-runtime'
import { AgentProfileLaunchError } from '../../../shared/agent-profile/claude-profile-startup-args'

/** Why: the profile files sit in this machine's userData, which a WSL agent cannot read. */
export function assertAgentProfileHostIsLocal(args: {
  cwd: string | null | undefined
  runtime: AgentLaunchRuntime | Error
}): void {
  const { cwd, runtime } = args
  // An unresolved runtime fails the launch on its own.
  if (runtime instanceof Error) {
    return
  }
  // Same verdict as the renderer's check before a tab opens (#130).
  if (agentProfileRuntimeRunsElsewhere(runtime, cwd, process.platform)) {
    throw new AgentProfileLaunchError('agent_profile_host_unsupported')
  }
}
