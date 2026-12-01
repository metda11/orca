import { useAppStore } from '@/store/index'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { nativeChatPreferenceFor } from '../../../../shared/agent-launch/choices/structured-native-chat-launch-route'
import { shouldOfferQuickStartProfilePicker } from '../../../../shared/agent-profile/agent-profile-start-rule'
import { resolveAgentLaunchExecutionContext } from '@/lib/agent-session/launch/new-tab/launch-agent-execution-context'
import { agentProfileHostIsLocal } from '@/lib/agent-session/launch/new-tab/launch-agent-tab-profile'
import { readAgentProfileRoot } from '@/lib/agent-session/launch/profile/agent-profile-root'
import { askForProfileThenStart } from './profile-start-choice'
import { readAskOnQuickStart } from './profile-quick-start-opt-out'

/**
 * Runs a quick start of an agent (keyboard shortcut, floating terminal button). A local Claude start
 * that opens a terminal first asks which profile to use, unless the user switched that off; the
 * launch reads the choice with `pickedProfileLaunchArgs()`. Returns at once; the picker starts later.
 */
export function startAgentWithProfileChoice(args: {
  agent: TuiAgent
  worktreeId: string
  /** Starts the agent; false means it did not start. Must build its launch arguments synchronously. */
  launch: () => boolean
  focusesItself?: true
}): void {
  const { agent, worktreeId, launch } = args
  if (!quickStartAsksForProfile(agent, worktreeId)) {
    launch()
    return
  }
  askForProfileThenStart(launch, {
    worktreeId,
    ...(args.focusesItself ? { focusesItself: true as const } : {})
  })
}

function quickStartAsksForProfile(agent: TuiAgent, worktreeId: string): boolean {
  // Cheap checks first: a start that cannot ask never touches the workspace's execution context.
  if (agent !== 'claude' || readAgentProfileRoot() === null || !readAskOnQuickStart()) {
    return false
  }
  const store = useAppStore.getState()
  const execution = resolveAgentLaunchExecutionContext(store, { worktreeId })
  return (
    !('unavailable' in execution) &&
    shouldOfferQuickStartProfilePicker({
      agent,
      prefersChat: nativeChatPreferenceFor(store.settings, agent),
      askOnQuickStart: true,
      hostIsLocal: agentProfileHostIsLocal(store, worktreeId, execution.isRemote),
      profileRootSet: true
    })
  )
}

/** Whether a launch outcome is a start (not refused, not dropped). */
export function agentLaunchStarted(result: object | null | undefined): boolean {
  return Boolean(result) && !('refused' in (result as object))
}
