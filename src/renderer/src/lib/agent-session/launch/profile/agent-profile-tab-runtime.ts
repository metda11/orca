import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { resolveTerminalCreatedShell } from '@/store/terminals/tabs/creation/terminal-created-shell'
import { getLocalProjectExecutionRuntimeContext } from '@/runtime/hosts/preflight/local-preflight-context'
import {
  getCachedWindowsTerminalCapabilities,
  hasCachedWindowsTerminalCapabilities
} from '@/runtime/hosts/capabilities/windows-terminal-capabilities'
import type { AppState } from '@/store/types'
import { localSpawnRunsAgentProfileElsewhere } from '../../../../../../shared/agent-profile/agent-profile-local-runtime'

/**
 * Whether a new terminal tab of this local workspace would start Claude in WSL, where its profile
 * files are not readable (#130): the Windows shell setting `wsl.exe` or a WSL project runtime on a
 * Windows path. Decided like main's `pty:spawn` from what that spawn sends: the shell `createTab`
 * gives the tab and the project runtime the pane binds (`bindPaneProjectRuntime`). Main stays the
 * authority and refuses on its own (#122); this only keeps the picker from offering such a start.
 */
export function agentProfileTabRunsElsewhere(store: AppState, worktreeId: string): boolean {
  const { createdShellOverride } = resolveTerminalCreatedShell(
    store,
    worktreeId,
    undefined,
    undefined,
    undefined
  )
  const capabilities = hasCachedWindowsTerminalCapabilities()
    ? getCachedWindowsTerminalCapabilities()
    : null
  return localSpawnRunsAgentProfileElsewhere({
    hostPlatform: getRendererAppPlatform(),
    cwd: store.getKnownWorktreeById?.(worktreeId)?.path ?? null,
    shellOverride: createdShellOverride,
    projectRuntime: getLocalProjectExecutionRuntimeContext(store, worktreeId, undefined, {
      wslAvailable: capabilities?.wslAvailable,
      availableWslDistros: capabilities?.wslDistros ?? null
    }),
    settings: store.settings
  })
}
