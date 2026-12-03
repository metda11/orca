import { describe, expect, it } from 'vitest'
import { resolveAgentStartupPlanInputs } from '../agent-launch/startup/agent-startup-plan-inputs'
import { buildAgentStartupPlan } from '../agent-launch/startup/tui-agent-startup'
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

const SKIP = '--dangerously-skip-permissions'
const planOnly: ClaudeAgentProfile = { id: 'plan', name: 'Plan only', permissionMode: 'plan' }
const askFirst: ClaudeAgentProfile = { id: 'ask', name: 'Ask', permissionMode: 'default' }

/**
 * The command the PTY runs for this start, as every host builds it from the plan inputs. Without
 * `profiles`, the picker's list; the map and automations pass `[]` and the profile in the request.
 */
function launchCommand(
  args: Partial<PlanArgs>,
  profileId?: string,
  start: { profile?: ClaudeAgentProfile; profiles?: readonly ClaudeAgentProfile[] } = {}
) {
  const inputs = resolveAgentStartupPlanInputsWithProfile({
    agent: 'claude',
    settings: {},
    platform: 'linux',
    isRemote: false,
    shell: 'posix',
    ...args,
    ...(profileId
      ? {
          agentProfile: {
            id: profileId,
            rootDir: '/d',
            ...(start.profile ? { profile: start.profile } : {})
          }
        }
      : {}),
    agentProfiles: start.profiles ?? [profile, planOnly, askFirst]
  })
  const plan = buildAgentStartupPlan({ ...inputs, prompt: '', allowEmptyPromptLaunch: true })
  return plan?.launchCommand ?? ''
}

describe("a profile's permission mode replaces Orca's own permission (#84)", () => {
  const fullAccess = { agentPermissionDefault: 'full-access' as const }

  it("drops Orca's skip-permissions when the profile states a mode", () => {
    expect(launchCommand({ settings: fullAccess })).toContain(SKIP)
    expect(launchCommand({ settings: fullAccess }, 'plan')).toBe(
      "claude '--permission-mode' 'plan'"
    )
  })

  it('drops it for a profile main resolved (map, solar system, automation) and for older settings', () => {
    // Map and automation hand the profile in the request; the list need not hold it (central profile).
    expect(
      launchCommand({ settings: fullAccess }, 'plan', { profile: planOnly, profiles: [] })
    ).toBe("claude '--permission-mode' 'plan'")
    // Settings saved before the permission was a choice fall back to Orca's skip default.
    expect(launchCommand({ settings: {} })).toContain(SKIP)
    expect(launchCommand({ settings: {} }, 'plan')).toBe("claude '--permission-mode' 'plan'")
  })

  it("drops Orca's Ask flag, which came after the profile's mode", () => {
    const ask = { agentPermissionDefault: 'ask' as const }
    expect(launchCommand({ settings: ask })).toContain("'--permission-mode' 'default'")
    expect(launchCommand({ settings: ask }, 'plan')).toBe("claude '--permission-mode' 'plan'")
  })

  it('states default too, so Claude asks instead of following Orca or its own defaultMode', () => {
    expect(launchCommand({ settings: fullAccess }, 'ask')).toBe(
      "claude '--permission-mode' 'default'"
    )
  })

  it('also wins over a per-launch permission pick and an agent override', () => {
    expect(
      launchCommand(
        { settings: fullAccess, sessionOptions: { permissionMode: 'full-access' } },
        'ask'
      )
    ).toBe("claude '--permission-mode' 'default'")
    expect(
      launchCommand(
        {
          settings: {
            agentPermissionDefault: 'ask',
            agentPermissionOverrides: { claude: 'full-access' }
          }
        },
        'plan'
      )
    ).toBe("claude '--permission-mode' 'plan'")
  })

  it('still refuses an unknown profile and another agent, before anything starts', () => {
    expect(() => launchCommand({ settings: fullAccess }, 'gone')).toThrow('agent_profile_unknown')
    expect(() => launchCommand({ agent: 'codex', settings: fullAccess }, 'plan')).toThrow(
      'agent_profile_agent_unsupported'
    )
  })

  it("keeps the user's own Arguments behind the profile", () => {
    expect(
      launchCommand(
        { settings: { ...fullAccess, agentDefaultArgs: { claude: '--verbose' } } },
        'plan'
      )
    ).toBe("claude '--permission-mode' 'plan' '--verbose'")
  })

  it('leaves a profile without a mode and a start without a profile as they were', () => {
    const noProfile = launchCommand({ settings: fullAccess })
    expect(noProfile).toBe(`claude '${SKIP}'`)
    expect(launchCommand({ settings: fullAccess }, 'p1')).toBe(
      `claude '--settings' '/d/agent-profiles/p1/settings.json' '--mcp-config' '/d/agent-profiles/p1/mcp.json' '--strict-mcp-config' '--model' 'opus' '${SKIP}'`
    )
    const plain: PlanArgs = {
      agent: 'claude',
      settings: fullAccess,
      platform: 'linux',
      isRemote: false,
      shell: 'posix'
    }
    expect(
      resolveAgentStartupPlanInputsWithProfile({ ...plain, agentProfiles: [planOnly] })
    ).toEqual(resolveAgentStartupPlanInputs(plain))
  })
})
