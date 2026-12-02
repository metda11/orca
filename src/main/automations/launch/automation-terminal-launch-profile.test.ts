import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentProfileLaunchRequest } from '../../../shared/agent-profile/claude-profile-startup-args'
import type { AgentLaunchSurfaceExecution } from '../../agent-launch/agent-launch-execution'

// The automation's prepared profile must reach main's startup plan on both workspace modes.

const request: AgentProfileLaunchRequest = { id: 'worker', rootDir: '/data' }

vi.mock('./automation-agent-profile-launch', () => ({
  prepareAutomationAgentProfile: vi.fn(async () => request)
}))
vi.mock('./automation-existing-workspace', () => ({
  requireWorkspaceId: (automation: { workspaceId?: string }) => automation.workspaceId,
  resolveLocalExistingWorkspace: async () => ({
    managedWorktree: { id: 'wt-1', path: '/work', displayName: 'Work' },
    scope: { folderWorkspace: null }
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

const runtime = {
  createManagedWorktree: vi.fn(async () => ({
    worktree: { id: 'wt-new', displayName: 'New' },
    startupTerminal: { handle: 'h-new', paneKey: 'tab:leaf' }
  })),
  launchAgentTerminal: vi.fn(async () => ({ handle: 'h-existing', paneKey: 'tab:leaf' }))
}

function launch(workspaceMode: 'new_per_run' | 'existing') {
  return launchAutomationTerminalAgent(runtime as never, {
    automation: {
      id: 'a1',
      agentId: 'claude',
      agentProfileId: 'worker',
      workspaceMode,
      workspaceId: 'wt-1',
      prompt: 'go'
    } as never,
    run: { id: 'r1', title: 'Run', scheduledFor: 0, trigger: 'manual' } as never,
    target: { repo: { id: 'repo-1', path: '/repo', connectionId: null } } as never,
    runs: [],
    settings: { agentProfiles: [] }
  })
}

beforeEach(() => {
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
})
