import { describe, expect, it } from 'vitest'
import { AGENT_PROFILE_SPAWN_ENV } from '../../../shared/agent-profile/agent-profile-spawn-carrier'
import { resolveAgentTerminalCreateOptions } from '../../runtime/terminal/launch/runtime-agent-terminal-startup'

// Main's terminal create never reads the profile marker; only the window's pty:spawn does. A marker
// that arrives here means a profile start lost its path (for example when upstream stops spawning
// such tabs in the window), and the create must fail instead of starting Claude unprepared.

const workspace = { id: 'wt-1', path: '/work', connectionId: null, repo: null } as never
const host = { store: undefined, hostIdentity: 'test', toSessionOptions: () => undefined }

describe('terminal create with the profile marker', () => {
  it('refuses the create before anything is planned or spawned', async () => {
    await expect(
      resolveAgentTerminalCreateOptions(
        workspace,
        { command: 'claude', env: { [AGENT_PROFILE_SPAWN_ENV]: 'p1', FOO: '1' } },
        host
      )
    ).rejects.toThrow('agent_profile_host_unsupported')
  })

  it('passes a create without the marker through as before', async () => {
    const opts = { command: 'claude', env: { FOO: '1' } }
    await expect(resolveAgentTerminalCreateOptions(workspace, opts, host)).resolves.toBe(opts)
  })
})
