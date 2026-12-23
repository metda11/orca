import { randomUUID } from 'node:crypto'
import { parseExecutionHostId } from '../../../shared/execution-host/execution-host'
import { makePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import {
  AGENT_PROFILE_REFUSAL_MESSAGES,
  agentProfileRefusalMessage
} from '../../../shared/agent-profile/agent-profile-refusal-copy'
import { AgentProfileLaunchError } from '../../../shared/agent-profile/claude-profile-startup-args'
import { classifyProfileHost } from '../../../shared/agent-profile/universe/profile-host'
import type {
  ProfileStartAnswer,
  ProfileStartFailureCode
} from '../../../shared/agent-profile/universe/profile-start-answer'
import {
  decideProfileStart,
  type ProfileStartRefusal
} from '../../../shared/agent-profile/universe/profile-start-decision'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { agentProfileDigest, loadAgentProfileCatalog } from './agent-profile-catalog-service'
import { resolveAgentProfileLaunchRequest } from './agent-profile-launch-request'
import { resolveAgentProfileLaunchRuntime } from './agent-profile-launch-runtime'
import { mapWorkspaceSelector } from './agent-profile-map-workspace-selector'
import { agentProfileSettingsStoreOf } from './agent-profile-runtime-store'

export type ProfileStartRuntime = Pick<
  OrcaRuntimeService,
  'requireStore' | 'resolveManagedTerminalWorkspaceTarget' | 'createTerminal'
>

const MAP_REFUSAL_MESSAGES: Record<ProfileStartRefusal, string> = {
  no_workspace: 'Open a workspace to start a profile in it.',
  unknown: AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_unknown,
  stale: 'The profile changed since the map was drawn. Review it and start again.',
  host_unsupported: AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_host_unsupported,
  account_unsupported: AGENT_PROFILE_REFUSAL_MESSAGES.agent_profile_account_unsupported
}

const LAUNCH_ERROR_CODES: Record<AgentProfileLaunchError['code'], ProfileStartFailureCode> = {
  agent_profile_agent_unsupported: 'agent_unsupported',
  agent_profile_host_unsupported: 'host_unsupported',
  agent_profile_unknown: 'unknown',
  agent_profile_account_unsupported: 'account_unsupported',
  agent_profile_id_invalid: 'id_invalid',
  agent_profile_preflight_failed: 'preflight_failed'
}

const MAX_DETAIL_LENGTH = 200

function refused(code: ProfileStartRefusal): ProfileStartAnswer {
  return { ok: false, code, message: MAP_REFUSAL_MESSAGES[code] }
}

/**
 * The workspace the map named, with the host it runs on; null when it is gone, is the floating
 * workspace (no folder of its own to start a profile in) or its id has a form the plugin host
 * never gives. Shared with the preflight preview.
 */
export async function resolveMapWorkspace(
  runtime: Pick<OrcaRuntimeService, 'resolveManagedTerminalWorkspaceTarget'>,
  workspaceId: string
) {
  const selector = mapWorkspaceSelector(workspaceId)
  if (!selector) {
    return null
  }
  const target = await runtime
    .resolveManagedTerminalWorkspaceTarget(selector, undefined, false)
    .catch((error: unknown) => {
      if (error instanceof Error && error.message === 'selector_not_found') {
        return null
      }
      throw error
    })
  if (!target?.managedWorktree) {
    return null
  }
  const { scope } = target
  const hostId =
    scope.folderWorkspace?.executionHostId ??
    target.managedWorktree.hostId ??
    (scope.connectionId ? `ssh:${encodeURIComponent(scope.connectionId)}` : null)
  return { selector, scope, hostId }
}

/**
 * Starts Claude with a profile in a workspace the map named, the way an automation run does:
 * the same file materialization and preflight, then a terminal with the resolved profile in a new
 * tab whose pane the run record names, selected while the window still shows that workspace.
 * Every refusal happens before anything is written, and no path starts Claude without the profile.
 */
export async function startProfileFromMap(
  runtime: ProfileStartRuntime,
  request: { workspaceId: string; profileId: string; expectedDigest: string },
  options: { userDataDir?: string } = {}
): Promise<ProfileStartAnswer> {
  const store = agentProfileSettingsStoreOf(runtime.requireStore())
  if (!store) {
    // Empty like a failure without Orca's error text, so a panel words it itself (see below).
    return { ok: false, code: 'launch_failed', message: '' }
  }
  const catalog = await loadAgentProfileCatalog(store)
  const entry = catalog.entries.find((item) => item.profile.id === request.profileId) ?? null

  const workspace = await resolveMapWorkspace(runtime, request.workspaceId)
  if (!workspace) {
    return refused('no_workspace')
  }
  const { selector, scope, hostId } = workspace
  const decision = decideProfileStart({
    entry: entry ? { accountLinked: entry.profile.accountId !== undefined } : null,
    expectedDigest: request.expectedDigest,
    currentDigest: entry ? agentProfileDigest(entry.profile) : null,
    host: classifyProfileHost({ path: scope.path, hostId })
  })
  if (decision.kind === 'refuse') {
    return refused(decision.code)
  }

  // Why minted here: the run record must name its pane before the spawn, as a start from the
  // window does, or the header chip and the session binding never find the run.
  const tabId = randomUUID()
  const leafId = randomUUID()
  try {
    const agentProfile = await resolveAgentProfileLaunchRequest({
      profileId: request.profileId,
      agentId: 'claude',
      repo: scope.repo ?? {
        path: scope.path,
        connectionId: scope.connectionId,
        executionHostId: parseExecutionHostId(hostId)?.id
      },
      cwd: scope.path,
      settings: store.getSettings(),
      paneKey: makePaneKey(tabId, leafId),
      launchRuntime: () => resolveAgentProfileLaunchRuntime(runtime.requireStore(), scope),
      ...(options.userDataDir ? { userDataDir: options.userDataDir } : {})
    })
    await runtime.createTerminal(selector, {
      startupAgent: 'claude',
      agentProfile,
      title: agentProfile.profile?.name ?? request.profileId,
      tabId,
      leafId,
      // A live pane under this key would be attached, not started in: the runtime refuses that.
      requireFreshPane: true,
      // The person pressed Start: the new tab comes to the front, like a launch from the window.
      presentation: 'focused',
      // Why not the plain focused reveal: it pulls the window back to this workspace, even when the
      // person moved on during the start. Select the tab only while the window still shows it.
      agentLaunchViewer: () => 'focus-in-workspace',
      // The person pressed Start: a stopped WSL distro may be woken, like an agent launch from the window.
      wslUserAct: true
    })
    return { ok: true }
  } catch (error) {
    if (error instanceof AgentProfileLaunchError) {
      return {
        ok: false,
        code: LAUNCH_ERROR_CODES[error.code],
        message: agentProfileRefusalMessage(error),
        ...(error.findings.length ? { findings: [...error.findings] } : {})
      }
    }
    // Why no English sentence of our own: the panels show this as Orca's untranslated error text
    // behind their localized lead-in; without one they word the failure in the UI language (#104).
    return {
      ok: false,
      code: 'launch_failed',
      message: (error instanceof Error ? error.message : '').slice(0, MAX_DETAIL_LENGTH)
    }
  }
}
