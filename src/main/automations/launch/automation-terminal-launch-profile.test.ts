import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentProfileLaunchRequest } from '../../../shared/agent-profile/claude-profile-startup-args'
import type { AgentLaunchSurfaceExecution } from '../../agent-launch/agent-launch-execution'
import {
  allocateTerminalPaneIdentity,
  paneIdentity
} from '../../runtime/terminal/identity/runtime-terminal-pane-identity'
import { prepareAutomationAgentProfile } from './automation-agent-profile-launch'

// The automation's prepared profile must reach main's startup plan on both workspace modes, and
// its run record must name the pane the terminal starts in (#116).

const request: AgentProfileLaunchRequest = { id: 'worker', rootDir: '/data' }

vi.mock('./automation-agent-profile-launch', async (importOriginal) => ({
  // The real pane minting: the runtime must adopt what it mints.
  ...(await importOriginal<Record<string, unknown>>()),
  prepareAutomationAgentProfile: vi.fn(async (args: { automation: { agentProfileId?: string } }) =>
    args.automation.agentProfileId ? request : undefined
  )
}))
vi.mock('./automation-existing-workspace', () => ({
  requireWorkspaceId: (automation: { workspaceId?: string }) => automation.workspaceId,
  resolveLocalExistingWorkspace: async () => ({
    managedWorktree: { id: 'wt-1', path: '/work', displayName: 'Work' },
    scope: { id: 'wt-1', path: 'C:\\work', connectionId: null, repo: null, folderWorkspace: null }
  })
}))
vi.mock('./automation-workspace-create', () => ({
  buildAutomationWorktreeCreateArgs: () => ({
    repoSelector: 'id:repo-1',
    name: 'auto-run',
    startupAgent: 'claude',
    startupPrompt: 'go'
  })
}))
vi.mock('../../../shared/automations/launch/automation-launch-setup', () => ({
  automationTerminalLaunchInputs: () => ({})
}))
vi.mock('../../runtime/rpc/methods/agent-launch/agent-launch-terminal-prompt', () => ({
  deliverTerminalAgentLaunchPrompt: vi.fn()
}))
vi.mock('../../agent-launch/agent-launch-executor', () => ({
  openAgentLaunch: async (execution: AgentLaunchSurfaceExecution) => {
    const target = execution.intent.target
    if (target.kind === 'create-worktree') {
      const created = await execution.workspaces!.createWorktree!({
        startupAgent: 'claude'
      } as never)
      return opened(created.worktreeId, created.startupTerminalHandle)
    }
    const launched = await execution.surfaces!.createTerminalAgent!({ worktreeId: 'wt-1' } as never)
    return opened('wt-1', launched.handle)
  }
}))

function opened(worktreeId: string, handle: string | undefined) {
  return {
    surface: { outcome: { kind: 'terminal', handle }, worktreeId },
    terminalCreation: {},
    settlement: Promise.resolve({ status: 'fulfilled', value: {} })
  }
}

import { launchAutomationTerminalAgent } from './automation-terminal-launch'
import { createAutomationLaunchGate } from './automation-launch-gate'

const runtime = {
  createManagedWorktree: vi.fn(async () => ({
    worktree: { id: 'wt-new', displayName: 'New' },
    startupTerminal: { handle: 'h-new', paneKey: 'tab:leaf' }
  })),
  launchAgentTerminal: vi.fn(async () => ({ handle: 'h-existing', paneKey: 'tab:leaf' })),
  requireStore: () => ({
    getSettings: () => ({ terminalWindowsShell: 'wsl.exe', workspaceDir: 'C:\\worktrees' })
  })
}

function launch(
  workspaceMode: 'new_per_run' | 'existing',
  agentProfileId: string | null = 'worker'
) {
  return launchAutomationTerminalAgent(runtime as never, {
    automation: {
      id: 'a1',
      agentId: 'claude',
      ...(agentProfileId ? { agentProfileId } : {}),
      workspaceMode,
      workspaceId: 'wt-1',
      prompt: 'go'
    } as never,
    run: { id: 'r1', title: 'Run', scheduledFor: 0, trigger: 'manual' } as never,
    target: { repo: { id: 'repo-1', path: '/repo', connectionId: null } } as never,
    runs: [],
    settings: { agentProfiles: [] },
    gate: createAutomationLaunchGate(() => true)
  })
}

const prepare = vi.mocked(prepareAutomationAgentProfile)

/** The pane the run record was written for. */
function recordedPaneKey(call = 0): string | undefined {
  return prepare.mock.calls[call]?.[0]?.paneKey
}

function startedPaneKeys() {
  const created = runtime.createManagedWorktree.mock.calls as unknown as [
    { startupPaneKey?: string }
  ][]
  const launched = runtime.launchAgentTerminal.mock.calls as unknown as [
    string,
    { paneKey?: string }
  ][]
  return [
    ...created.map(([args]) => args.startupPaneKey),
    ...launched.map(([, opts]) => opts.paneKey)
  ]
}

beforeEach(() => {
  prepare.mockClear()
  runtime.createManagedWorktree.mockClear()
  runtime.launchAgentTerminal.mockClear()
})

describe('automation terminal launch with a profile', () => {
  it('hands the profile to the startup terminal of a new workspace', async () => {
    await launch('new_per_run')
    expect(runtime.createManagedWorktree).toHaveBeenCalledWith(
      expect.objectContaining({ startupAgent: 'claude', startupAgentProfile: request })
    )
  })

  it('hands the profile to the terminal it opens in an existing workspace', async () => {
    await launch('existing')
    expect(runtime.launchAgentTerminal).toHaveBeenCalledWith(
      'id:wt-1',
      expect.objectContaining({ agent: 'claude', agentProfile: request }),
      expect.anything()
    )
  })

  it.each(['new_per_run', 'existing'] as const)(
    'records the run on the pane its terminal starts in (%s)',
    async (mode) => {
      await launch(mode)

      const paneKey = recordedPaneKey()
      expect(paneKey).toBeDefined()
      // Minted before the spawn and adopted unchanged by the runtime, so the chip finds the run.
      expect(allocateTerminalPaneIdentity(paneIdentity(paneKey)).paneKey).toBe(paneKey)
      expect(startedPaneKeys()).toEqual([paneKey])
    }
  )

  it('gives each run its own pane', async () => {
    await launch('existing')
    await launch('existing')

    expect(recordedPaneKey(0)).not.toBe(recordedPaneKey(1))
    expect(startedPaneKeys()).toEqual([recordedPaneKey(0), recordedPaneKey(1)])
  })

  it.each(['new_per_run', 'existing'] as const)(
    'checks the runtime the terminal will run in before the profile is written (%s, #129)',
    async (mode) => {
      await launch(mode)

      const launchRuntime = prepare.mock.calls[0]?.[0]?.launchRuntime
      // Why stubbed: the Windows shell setting only applies on a Windows host; every OS runs this test.
      const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
      Object.defineProperty(process, 'platform', { value: 'win32' })
      try {
        expect(launchRuntime?.()).toMatchObject({ pty: { shellOverride: 'wsl.exe' } })
      } finally {
        Object.defineProperty(process, 'platform', platform)
      }
    }
  )

  it.each(['new_per_run', 'existing'] as const)(
    'leaves the pane to the runtime without a profile (%s)',
    async (mode) => {
      await launch(mode, null)

      expect(recordedPaneKey()).toBeUndefined()
      expect(startedPaneKeys()).toEqual([undefined])
    }
  )
})
