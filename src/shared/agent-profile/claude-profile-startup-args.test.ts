import { describe, expect, it } from 'vitest'
import { resolveAgentStartupPlanInputs } from '../agent-launch/startup/agent-startup-plan-inputs'
import {
  resolveAgentStartupPlanInputsWithProfile,
  resolveClaudeProfileStartupArgs,
  withAgentProfileStartupArgs,
  type AgentProfileLaunchRequest
} from './claude-profile-startup-args'
import type { ClaudeAgentProfile } from './agent-profile-types'

const profile: ClaudeAgentProfile = {
  id: 'p1',
  name: 'Review',
  enabledPlugins: ['a@m'],
  mcpServers: { s: { command: 'x' } },
  model: 'opus'
}

describe('resolveClaudeProfileStartupArgs', () => {
  it('quotes the profile file paths for the shell that runs the agent', () => {
    const request = { id: 'p1', rootDir: 'C:\\Users\\a b\\Orca' }
    const args = (shell: 'posix' | 'powershell') =>
      resolveClaudeProfileStartupArgs({
        agent: 'claude',
        profiles: [profile],
        request,
        shell,
        isRemote: false
      })
    expect(args('powershell')).toContain(
      "'C:\\Users\\a b\\Orca\\agent-profiles\\p1\\settings.json'"
    )
    expect(args('posix')).toContain('--model opus')
  })

  it('uses the profile main resolved when settings do not list it (central profile)', () => {
    const args = resolveClaudeProfileStartupArgs({
      agent: 'claude',
      profiles: [],
      request: { id: 'p1', rootDir: '/d', profile },
      shell: 'posix',
      isRemote: false
    })
    expect(args).toContain('--model opus')
  })

  it('refuses hosts and agents that cannot read the profile files', () => {
    const base = {
      profiles: [profile],
      request: { id: 'p1', rootDir: '/d' },
      shell: 'posix' as const
    }
    expect(() =>
      resolveClaudeProfileStartupArgs({ ...base, agent: 'claude', isRemote: true })
    ).toThrow('agent_profile_host_unsupported')
    expect(() =>
      resolveClaudeProfileStartupArgs({ ...base, agent: 'codex', isRemote: false })
    ).toThrow('agent_profile_agent_unsupported')
    expect(() =>
      resolveClaudeProfileStartupArgs({
        ...base,
        request: { id: 'gone', rootDir: '/d' },
        agent: 'claude',
        isRemote: false
      })
    ).toThrow('agent_profile_unknown')
  })
})

type PlanArgs = Parameters<typeof resolveAgentStartupPlanInputs>[0]

/**
 * A startup plan for a profile start, as every host builds it. The literals below were pinned
 * against the planner before #61 moved the profile out of it; the drop-in must reproduce them.
 */
function planWithProfile(
  args: PlanArgs,
  request: AgentProfileLaunchRequest,
  profiles: readonly ClaudeAgentProfile[] | undefined = [profile]
) {
  return resolveAgentStartupPlanInputsWithProfile({
    ...args,
    agentProfile: request,
    agentProfiles: profiles
  })
}

const winRoot = 'C:\\Users\\a b\\Orca'

describe('startup plan with a profile', () => {
  it('puts profile flags before the launch args so explicit picks still win', () => {
    const inputs = planWithProfile(
      {
        agent: 'claude',
        settings: {},
        platform: 'linux',
        isRemote: false,
        shell: 'posix',
        agentArgs: '--model sonnet'
      },
      { id: 'p1', rootDir: '/data' }
    )
    expect(inputs.agentArgs).toBe(
      '--settings /data/agent-profiles/p1/settings.json --mcp-config /data/agent-profiles/p1/mcp.json --strict-mcp-config --model opus --model sonnet'
    )
  })

  it('quotes for PowerShell and keeps the Settings default args behind the profile', () => {
    const inputs = planWithProfile(
      {
        agent: 'claude',
        settings: { agentDefaultArgs: { claude: '--model haiku' } },
        platform: 'win32',
        isRemote: false,
        shell: 'powershell'
      },
      { id: 'p1', rootDir: winRoot }
    )
    expect(inputs.agentArgs).toMatchInlineSnapshot(
      `"--settings 'C:\\Users\\a b\\Orca\\agent-profiles\\p1\\settings.json' --mcp-config 'C:\\Users\\a b\\Orca\\agent-profiles\\p1\\mcp.json' --strict-mcp-config --model opus --model haiku"`
    )
    expect(inputs.shell).toBe('powershell')
  })

  it('quotes for cmd when that is the shell the plan resolved', () => {
    const inputs = planWithProfile(
      {
        agent: 'claude',
        settings: { terminalWindowsShell: 'cmd.exe' },
        platform: 'win32',
        isRemote: false,
        shell: undefined,
        agentArgs: '--model sonnet'
      },
      { id: 'p1', rootDir: winRoot }
    )
    expect(inputs.shell).toBe('cmd')
    expect(inputs.agentArgs).toMatchInlineSnapshot(
      `"--settings "C:\\Users\\a b\\Orca\\agent-profiles\\p1\\settings.json" --mcp-config "C:\\Users\\a b\\Orca\\agent-profiles\\p1\\mcp.json" --strict-mcp-config --model opus --model sonnet"`
    )
  })

  it('keeps a permission pick and saved extras after the profile', () => {
    const inputs = planWithProfile(
      {
        agent: 'claude',
        settings: {},
        platform: 'linux',
        isRemote: false,
        shell: 'posix',
        agentArgs: '  --model sonnet  ',
        extraAgentArgs: '--add-dir /work',
        sessionOptions: { permissionMode: 'accept-edits' }
      },
      { id: 'p1', rootDir: '/data' }
    )
    expect(inputs.agentArgs).toMatchInlineSnapshot(
      `"--settings /data/agent-profiles/p1/settings.json --mcp-config /data/agent-profiles/p1/mcp.json --strict-mcp-config --model opus '--model' 'sonnet' '--add-dir' '/work'"`
    )
    expect(inputs.sessionOptions).toMatchInlineSnapshot(`
      {
        "permissionMode": "accept-edits",
      }
    `)
  })

  it('uses the profile main resolved for a central profile and nothing else when no args remain', () => {
    const inputs = planWithProfile(
      {
        agent: 'claude',
        settings: {},
        platform: 'linux',
        isRemote: false,
        shell: 'posix',
        agentArgs: null
      },
      { id: 'p1', rootDir: '/d', profile },
      []
    )
    expect(inputs.agentArgs).toMatchInlineSnapshot(
      `"--settings /d/agent-profiles/p1/settings.json --mcp-config /d/agent-profiles/p1/mcp.json --strict-mcp-config --model opus"`
    )
  })

  it('refuses agents and hosts that cannot read the profile files', () => {
    const base: PlanArgs = {
      agent: 'claude',
      settings: {},
      platform: 'linux',
      isRemote: false,
      shell: 'posix'
    }
    expect(() => planWithProfile({ ...base, agent: 'codex' }, { id: 'p1', rootDir: '/d' })).toThrow(
      'agent_profile_agent_unsupported'
    )
    expect(() => planWithProfile({ ...base, isRemote: true }, { id: 'p1', rootDir: '/d' })).toThrow(
      'agent_profile_host_unsupported'
    )
  })

  it('leaves a start without a profile exactly as upstream planned it', () => {
    const args: PlanArgs = {
      agent: 'claude',
      settings: {},
      platform: 'linux',
      isRemote: false,
      shell: 'posix',
      agentArgs: ' --model sonnet '
    }
    const inputs = resolveAgentStartupPlanInputs(args)
    expect(withAgentProfileStartupArgs(inputs, { request: undefined, profiles: [profile] })).toBe(
      inputs
    )
    expect(resolveAgentStartupPlanInputsWithProfile({ ...args, agentProfiles: [profile] })).toEqual(
      inputs
    )
    expect(inputs.agentArgs).toBe(' --model sonnet ')
  })
})
