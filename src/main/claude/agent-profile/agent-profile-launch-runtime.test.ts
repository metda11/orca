import { afterEach, describe, expect, it } from 'vitest'
import { resolveTerminalAgentLaunchRuntime } from '../../runtime/terminal/launch/agent-launch-scope-runtime'
import type { TerminalWorkspaceLaunchScope } from '../../runtime/orchestration/terminal-authority/structured-sessions/runtime-legacy-worker-terminal-recovery-types'
import { resolveAgentProfileLaunchRuntime } from './agent-profile-launch-runtime'

// #129: the map and automations check the runtime before they write profile files; it must be the
// one `createTerminal` will start Claude in, not a second guess at it.

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform)
})

const scope = {
  id: 'repo-1::C:\\repo',
  path: 'C:\\repo',
  connectionId: null,
  repo: null,
  folderWorkspace: null
} as unknown as TerminalWorkspaceLaunchScope

function storeWithShell(terminalWindowsShell: string) {
  return { getSettings: () => ({ terminalWindowsShell }) } as unknown as Parameters<
    typeof resolveAgentProfileLaunchRuntime
  >[0]
}

describe('resolveAgentProfileLaunchRuntime', () => {
  it.each(['wsl.exe', 'pwsh.exe'])(
    'is the runtime createTerminal resolves for a Claude start (Windows shell %s)',
    async (shell) => {
      // Why stubbed: the Windows shell setting only applies on a Windows host; every OS runs this test.
      Object.defineProperty(process, 'platform', { value: 'win32' })
      const store = storeWithShell(shell)
      const runtime = resolveAgentProfileLaunchRuntime(store, scope)
      expect(runtime).toEqual(
        await resolveTerminalAgentLaunchRuntime(store, scope, 'claude', {}, true)
      )
      expect(runtime).toMatchObject({ platform: 'win32', pty: { shellOverride: shell } })
    }
  )
})
