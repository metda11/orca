import type { AgentLaunchRuntime } from '../../../shared/agent-launch/startup/agent-launch-runtime'
import type { Repo } from '../../../shared/repository/repo-types'
import type { TerminalWorkspaceLaunchScope } from '../../runtime/orchestration/terminal-authority/structured-sessions/runtime-legacy-worker-terminal-recovery-types'
import {
  newWorktreeLaunchScope,
  resolveStartupAgentLaunchRuntime
} from '../../runtime/terminal/launch/agent-launch-scope-runtime'

type LaunchRuntimeStore = Parameters<typeof resolveStartupAgentLaunchRuntime>[0]

/**
 * The runtime main's own Claude start in `scope` runs in: what `createTerminal` resolves for a
 * planned agent (`resolveTerminalAgentLaunchRuntime`) and a new worktree's startup resolves
 * (`resolveStartupAgentLaunchRuntime`). Why ahead of them: the map and automations write the
 * profile files and a run record before the terminal exists, so a WSL runtime refused only there
 * left both behind (#129). An Error (a runtime that needs repair) fails the start later, as before.
 */
export function resolveAgentProfileLaunchRuntime(
  store: LaunchRuntimeStore,
  scope: TerminalWorkspaceLaunchScope
): AgentLaunchRuntime | Error {
  return resolveStartupAgentLaunchRuntime(store, scope, 'claude').launchRuntime
}

/** The runtime of the worktree a run creates, as its startup resolves it before the worktree exists. */
export function resolveNewWorktreeAgentProfileLaunchRuntime(
  store: LaunchRuntimeStore,
  repo: Repo
): AgentLaunchRuntime | Error {
  return resolveAgentProfileLaunchRuntime(store, newWorktreeLaunchScope(repo, store.getSettings()))
}
