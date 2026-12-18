import type { ProjectExecutionRuntimeResolution } from '../../../shared/execution-host/project-execution-runtime'
import {
  executionRuntimePlatform,
  type AgentLaunchRuntime
} from '../../../shared/agent-launch/startup/agent-launch-runtime'
import {
  resolveLocalPtyOptions,
  type LocalPtySettings
} from '../../workspaces/execution-host/local-project-runtime-pty-options'

/**
 * The runtime a window `pty:spawn` will run its PTY in, resolved the way its preflight does
 * (`resolvePtySpawnStartupTarget` with the sent project runtime). Why ahead of it: the profile step
 * runs before that preflight, and a local Windows path can still run in WSL (`shellOverride`,
 * the `terminalWindowsShell` setting or a WSL project runtime), where Claude cannot read the
 * profile files in this machine's userData. A planned launch already owns its runtime (the preflight
 * takes its `plannedPty`); otherwise the preflight gets this runtime's PTY (#143), so a settings
 * change in between cannot reach the PTY.
 */
export function resolveAgentProfileSpawnRuntime(args: {
  spawn: {
    cwd?: string
    shellOverride?: string
    projectRuntime?: ProjectExecutionRuntimeResolution
  }
  settings: LocalPtySettings | undefined
  /** A planned launch's runtime (`paneAgentLaunch.launchRuntime`). */
  planned?: AgentLaunchRuntime
}): AgentLaunchRuntime | Error {
  const { spawn } = args
  if (args.planned) {
    return args.planned
  }
  try {
    return {
      platform: executionRuntimePlatform(spawn.projectRuntime, spawn.cwd, process.platform),
      pty: resolveLocalPtyOptions(
        args.settings,
        spawn.projectRuntime,
        spawn.shellOverride,
        // Same options as the window spawn's preflight (resolvePtySpawnStartupTarget).
        { deferGitBashFallback: true }
      )
    }
  } catch (error) {
    // A runtime that needs repair throws here as in the preflight; the profile step fails the spawn with it.
    return error instanceof Error ? error : new Error(String(error))
  }
}
