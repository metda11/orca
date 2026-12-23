import type { ProjectExecutionRuntimeResolution } from '../execution-host/project-execution-runtime'
import type { GlobalSettings } from '../settings/global-settings-types'
import { isWslUncPath } from '../file-access/wsl-paths'
import {
  isWslShellName,
  resolveLocalWindowsTerminalRuntimeOptions,
  type LocalWindowsTerminalRuntimeOptions
} from '../shell/launch/local-windows-terminal-runtime'
import {
  executionRuntimePlatform,
  type AgentLaunchRuntime
} from '../agent-launch/startup/agent-launch-runtime'

/**
 * Whether Claude started in `runtime` runs where this machine's userData, and so its profile
 * files, is not readable: a WSL shell, a WSL project runtime (another platform) or a `\\wsl$` folder.
 */
export function agentProfileRuntimeRunsElsewhere(
  runtime: AgentLaunchRuntime,
  cwd: string | null | undefined,
  hostPlatform: NodeJS.Platform
): boolean {
  return (
    isWslShellName(runtime.pty.shellOverride) ||
    runtime.platform !== hostPlatform ||
    Boolean(cwd && isWslUncPath(cwd))
  )
}

/**
 * Whether a local window `pty:spawn` with these inputs would start Claude where its profile files are
 * not readable, decided as main's profile step decides it (`resolveAgentProfileSpawnRuntime` with
 * `resolveLocalPtyOptions`, whose Windows core this calls, then the check above). For the renderer,
 * which cannot call main's resolver; a parity test pins both (#130). A project runtime that needs
 * repair answers false: main fails that spawn with its own error, which is no profile refusal.
 */
export function localSpawnRunsAgentProfileElsewhere(args: {
  hostPlatform: NodeJS.Platform
  cwd: string | null | undefined
  /** The tab's shell, as the spawn sends it. */
  shellOverride: string | undefined
  projectRuntime: ProjectExecutionRuntimeResolution | undefined
  settings:
    | Partial<
        Pick<
          GlobalSettings,
          'terminalWindowsShell' | 'terminalWindowsWslDistro' | 'terminalDefaultShell'
        >
      >
    | null
    | undefined
}): boolean {
  const settings = args.settings ?? undefined
  let pty: LocalWindowsTerminalRuntimeOptions
  try {
    pty =
      args.hostPlatform === 'win32'
        ? resolveLocalWindowsTerminalRuntimeOptions({
            requestedShellOverride: args.shellOverride,
            settings,
            projectRuntime: args.projectRuntime
          })
        : {
            shellOverride: args.shellOverride ?? (settings?.terminalDefaultShell || undefined),
            terminalWindowsWslDistro: null
          }
  } catch {
    return false
  }
  return agentProfileRuntimeRunsElsewhere(
    { platform: executionRuntimePlatform(args.projectRuntime, args.cwd, args.hostPlatform), pty },
    args.cwd,
    args.hostPlatform
  )
}
