import type { TuiAgent } from '../agent-launch/catalog/tui-agent'
import {
  resolveAgentStartupPlanInputs,
  type AgentStartupPlanInputs,
  type AgentStartupSettings
} from '../agent-launch/startup/agent-startup-plan-inputs'
import {
  quoteStartupArg,
  resolveStartupShell,
  type AgentStartupShell
} from '../agent-launch/startup/tui-agent-startup-shell'
import type { ClaudeAgentProfile } from './agent-profile-types'
import { claudeProfileLaunchFiles } from './claude-profile-files'
import { buildClaudeProfileLaunch, statedPermissionMode } from './claude-profile-launch-args'
import {
  formatAgentProfilePreflight,
  type AgentProfilePreflightFinding
} from './agent-profile-preflight'

// Flags and plain values stay readable (and visible to model detection); anything else is quoted.
const PLAIN_ARG = /^[A-Za-z0-9_./:=@+,-]+$/

export type AgentProfileLaunchRequest = {
  id: string
  /** Orca's userData folder on the machine that runs the agent. */
  rootDir: string
  /**
   * The profile main resolved for this start. Set when it may not live in `settings.agentProfiles`
   * (a central, read-only profile); the plan then does not look the id up again.
   */
  profile?: ClaudeAgentProfile
}

/** Refusal codes; hosts show them instead of starting a profile-less agent. */
export type AgentProfileRefusal =
  | 'agent_profile_agent_unsupported'
  | 'agent_profile_host_unsupported'
  | 'agent_profile_unknown'
  | 'agent_profile_account_unsupported'

export class AgentProfileLaunchError extends Error {
  constructor(
    readonly code:
      | AgentProfileRefusal
      | 'agent_profile_id_invalid'
      | 'agent_profile_preflight_failed',
    /** Set with `agent_profile_preflight_failed`: what the preflight found wrong with the profile. */
    readonly findings: readonly AgentProfilePreflightFinding[] = []
  ) {
    super(findings.length ? formatAgentProfilePreflight(findings) : code)
  }
}

export function findClaudeAgentProfile(
  profiles: readonly ClaudeAgentProfile[] | undefined,
  profileId: string
): ClaudeAgentProfile {
  const profile = profiles?.find((entry) => entry.id === profileId)
  if (!profile) {
    throw new AgentProfileLaunchError('agent_profile_unknown')
  }
  return profile
}

/** The profile a start names: the one main resolved, else the entry in `profiles`; undefined when neither. */
function startProfile(
  request: AgentProfileLaunchRequest,
  profiles: readonly ClaudeAgentProfile[] | undefined
): ClaudeAgentProfile | undefined {
  return request.profile?.id === request.id
    ? request.profile
    : profiles?.find((entry) => entry.id === request.id)
}

/**
 * The settings with Orca's own permission for `agent` set to `own` (Settings: "agent's own config"),
 * so the plan adds no permission flag or env of its own; everything else stays as configured.
 */
function withoutOrcaPermission<T extends AgentStartupSettings>(agent: TuiAgent, settings: T): T {
  return {
    ...settings,
    agentPermissionDefault: settings.agentPermissionDefault ?? 'own',
    agentPermissionOverrides: { ...settings.agentPermissionOverrides, [agent]: 'own' }
  }
}

/** Quoted profile argv for a startup plan; the files it names are written by main before the PTY spawns. */
export function resolveClaudeProfileStartupArgs(args: {
  agent: TuiAgent
  profiles: readonly ClaudeAgentProfile[] | undefined
  request: AgentProfileLaunchRequest
  shell: AgentStartupShell
  isRemote: boolean
}): string {
  if (args.agent !== 'claude') {
    throw new AgentProfileLaunchError('agent_profile_agent_unsupported')
  }
  // Why: the profile files live in this machine's userData, which a remote or WSL agent cannot read.
  if (args.isRemote) {
    throw new AgentProfileLaunchError('agent_profile_host_unsupported')
  }
  const profile =
    startProfile(args.request, args.profiles) ??
    findClaudeAgentProfile(args.profiles, args.request.id)
  const files = claudeProfileLaunchFiles(args.request.rootDir, profile.id)
  // The argv does not depend on installed plugins; only the settings file content does.
  const { argv } = buildClaudeProfileLaunch(profile, { installedPlugins: [], files })
  return argv.map((arg) => (PLAIN_ARG.test(arg) ? arg : quoteStartupArg(arg, args.shell))).join(' ')
}

/**
 * A startup plan with the profile's argv in front of its args; without a request, the plan as it was.
 * It runs after `resolveAgentStartupPlanInputs`, so the shared upstream planner stays untouched.
 * Throws `AgentProfileLaunchError` where the profile cannot apply.
 */
export function withAgentProfileStartupArgs(
  inputs: AgentStartupPlanInputs,
  profile: {
    request: AgentProfileLaunchRequest | undefined
    /** The profiles a start may name: settings plus central ones the host already knows. */
    profiles: readonly ClaudeAgentProfile[] | undefined
  }
): AgentStartupPlanInputs {
  if (!profile.request) {
    return inputs
  }
  const profileArgs = resolveClaudeProfileStartupArgs({
    agent: inputs.agent,
    profiles: profile.profiles,
    request: profile.request,
    // The shell the plan quotes its own args for, so both halves parse the same way.
    shell: resolveStartupShell(inputs.platform, inputs.shell),
    isRemote: inputs.isRemote
  })
  // Why first: later flags win, so an explicit model pick or the user's own args still override the
  // profile. Orca's own permission is not among them when the profile states a mode (see the drop-in).
  const agentArgs = [profileArgs, inputs.agentArgs?.trim() ?? ''].filter(Boolean).join(' ')
  return { ...inputs, agentArgs: agentArgs || (inputs.agentArgs ?? null) }
}

/**
 * Drop-in for `resolveAgentStartupPlanInputs` at the hosts that start a profile: the same plan, then
 * `withAgentProfileStartupArgs`. Why a drop-in: the host's call keeps its shape (a name and the
 * profile fields change), so a sync merges no re-indented upstream block.
 *
 * A profile that states a permission mode replaces Orca's own permission (#84): the plan is made as
 * with Settings' "own" choice, the way Orca yields to user args that carry a permission flag
 * (`EXTRA_CARRIERS`). Before, `--permission-mode plan` met Orca's `--dangerously-skip-permissions`,
 * or its Ask flag `--permission-mode default` behind it. The user's own args are not touched, and a
 * per-launch permission pick already yields to the profile's flag when the command is built.
 */
export function resolveAgentStartupPlanInputsWithProfile(
  args: Parameters<typeof resolveAgentStartupPlanInputs>[0] & {
    agentProfile?: AgentProfileLaunchRequest
    /** The profiles the start may name; without it, the settings' own list (main's hosts pass the whole row). */
    agentProfiles?: readonly ClaudeAgentProfile[]
  }
): AgentStartupPlanInputs {
  const { agentProfile, agentProfiles, ...plan } = args
  const settingsProfiles = (plan.settings as { agentProfiles?: readonly ClaudeAgentProfile[] })
    .agentProfiles
  const profiles = agentProfiles ?? settingsProfiles
  // An unknown profile plans as before; `withAgentProfileStartupArgs` refuses it in its usual order.
  const profile = agentProfile && startProfile(agentProfile, profiles)
  const replacesOrcaPermission =
    profile !== undefined && statedPermissionMode(profile) !== undefined
  return withAgentProfileStartupArgs(
    resolveAgentStartupPlanInputs(
      replacesOrcaPermission
        ? { ...plan, settings: withoutOrcaPermission(plan.agent, plan.settings) }
        : plan
    ),
    { request: agentProfile, profiles }
  )
}
