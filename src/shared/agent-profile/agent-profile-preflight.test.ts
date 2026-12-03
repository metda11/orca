import { describe, expect, it } from 'vitest'
import {
  claudeAgentFromArgs,
  evaluateClaudeProfilePreflight,
  mcpServerOfToolName
} from './agent-profile-preflight'

describe('mcpServerOfToolName', () => {
  it('reads the server out of the three tool name shapes', () => {
    expect(mcpServerOfToolName('mcp__github__create_issue')).toBe('github')
    expect(mcpServerOfToolName('mcp__github')).toBe('github')
    expect(mcpServerOfToolName('mcp__github__*')).toBe('github')
    expect(mcpServerOfToolName('Bash(git:*)')).toBeNull()
  })
})

describe('claudeAgentFromArgs', () => {
  it('finds --agent in either form and lets the last one win', () => {
    expect(claudeAgentFromArgs('--model x --agent reviewer')).toBe('reviewer')
    expect(claudeAgentFromArgs('--agent=a --agent "b c"')).toBe('b c')
    expect(claudeAgentFromArgs('--agentic x')).toBeUndefined()
    expect(claudeAgentFromArgs(undefined)).toBeUndefined()
  })
})

describe('evaluateClaudeProfilePreflight', () => {
  it('flags an MCP server with neither command nor url', () => {
    const findings = evaluateClaudeProfilePreflight(
      { id: 'p', name: 'P', mcpServers: { broken: { type: 'stdio' } } },
      {
        plugins: [],
        workspaceMcpServers: [],
        folderAgents: [],
        isEnvSet: () => true,
        existingPaths: new Set(),
        sideloadDisabled: false
      }
    )
    expect(findings).toMatchObject([{ code: 'mcp_server_invalid', subject: 'broken' }])
  })

  it('counts the agents of an org-synced plugin the profile does not list, since it stays on', () => {
    const plugin = (id: string, orgSyncedOn: boolean) => ({
      id,
      name: id.slice(0, id.indexOf('@')),
      enabled: true,
      ...(orgSyncedOn ? { orgSyncedOn } : {}),
      agents: ['helper'],
      mcpServers: []
    })
    const check = (agentName: string) =>
      evaluateClaudeProfilePreflight(
        { id: 'p', name: 'P', enabledPlugins: ['lean@m'] },
        {
          plugins: [plugin('lean@m', false), plugin('off@m', false), plugin('org@synced', true)],
          workspaceMcpServers: [],
          folderAgents: [],
          agentName,
          isEnvSet: () => true,
          existingPaths: new Set(),
          sideloadDisabled: false
        }
      )
    expect(check('org:helper')).toEqual([])
    expect(check('off:helper')).toMatchObject([{ code: 'agent_unknown', subject: 'off:helper' }])
  })

  it('without a plugin list counts only the agents of plugins Claude’s own settings keep on', () => {
    const check = (agentName: string) =>
      evaluateClaudeProfilePreflight(
        { id: 'p', name: 'P' },
        {
          plugins: [
            { id: 'on@m', name: 'on', enabled: true, agents: ['helper'], mcpServers: [] },
            { id: 'org@synced', name: 'org', enabled: false, agents: ['helper'], mcpServers: [] }
          ],
          workspaceMcpServers: [],
          folderAgents: [],
          agentName,
          isEnvSet: () => true,
          existingPaths: new Set(),
          sideloadDisabled: false
        }
      )
    expect(check('on:helper')).toEqual([])
    expect(check('org:helper')).toMatchObject([{ code: 'agent_unknown', subject: 'org:helper' }])
  })
})
