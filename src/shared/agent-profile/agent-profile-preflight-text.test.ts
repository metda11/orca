import { describe, expect, it } from 'vitest'
import {
  evaluateClaudeProfilePreflight,
  formatAgentProfilePreflight,
  type AgentProfilePreflightFinding,
  type AgentProfilePreflightInputs
} from './agent-profile-preflight'
import {
  agentProfilePreflightText,
  type AgentProfilePreflightTexts
} from './agent-profile-preflight-text'

const GERMAN: AgentProfilePreflightTexts = {
  plugin_missing: (subject) => `Plugin ${subject} fehlt.`,
  plugin_folder_missing: (subject) => `Ordner von ${subject} fehlt.`,
  plugin_dir_missing: (subject) => `Plugin-Ordner ${subject} fehlt.`,
  mcp_server_invalid: (_subject, server) => `MCP-Server ${server} ungültig.`,
  mcp_env_unset: (subject, server) => `MCP-Server ${server} liest ${subject}.`,
  mcp_script_missing: (subject, server) => `MCP-Server ${server} startet ${subject}.`,
  mcp_tool_server_unknown: (subject, server) => `Tool ${subject} nennt ${server} (unbekannt).`,
  mcp_tool_out_of_scope: (subject, server) => `Tool ${subject} nennt ${server} (außerhalb).`,
  agent_unknown: (subject) => `Agent ${subject} unbekannt.`,
  sideload_disabled: (_subject, _server, flags) => `Verworfen: ${flags}.`
}

const inputs: AgentProfilePreflightInputs = {
  plugins: [{ id: 'other@market', name: 'other', enabled: true, agents: [], mcpServers: ['db'] }],
  workspaceMcpServers: [],
  folderAgents: [],
  agentName: 'ghost',
  isEnvSet: () => false,
  existingPaths: new Set(),
  sideloadDisabled: true
}

describe('agentProfilePreflightText', () => {
  it('words every finding the preflight produces from its code and values', () => {
    const findings = evaluateClaudeProfilePreflight(
      {
        id: 'p',
        name: 'P',
        enabledPlugins: ['missing@market'],
        pluginDirs: ['/plugins/gone'],
        mcpServers: {
          broken: {},
          github: { command: './run.sh', env: { TOKEN: '${GH_TOKEN}' } }
        },
        allowedTools: ['mcp__nowhere__x'],
        disallowedTools: ['mcp__plugin_other_db__y']
      },
      inputs
    )
    expect(findings.map((finding) => agentProfilePreflightText(finding, GERMAN))).toEqual([
      'Plugin missing@market fehlt.',
      'Plugin-Ordner /plugins/gone fehlt.',
      'MCP-Server broken ungültig.',
      'MCP-Server github liest GH_TOKEN.',
      'MCP-Server github startet ./run.sh.',
      'Tool mcp__nowhere__x nennt nowhere (unbekannt).',
      'Tool mcp__plugin_other_db__y nennt plugin_other_db (außerhalb).',
      'Agent ghost unbekannt.',
      'Verworfen: --plugin-dir, --mcp-config.'
    ])
  })

  it('keeps the English message for spawn errors and automation run records', () => {
    const findings = evaluateClaudeProfilePreflight(
      { id: 'p', name: 'P', enabledPlugins: ['missing@market'] },
      { ...inputs, agentName: undefined, sideloadDisabled: false }
    )
    expect(formatAgentProfilePreflight(findings)).toBe(
      'Plugin missing@market is not installed here.'
    )
  })

  it("falls back to main's message when an older Orca sends no values or an unknown code", () => {
    const withoutServer: AgentProfilePreflightFinding = {
      code: 'mcp_env_unset',
      severity: 'warning',
      subject: 'GH_TOKEN',
      message: 'MCP server github reads GH_TOKEN.'
    }
    const withoutFlags: AgentProfilePreflightFinding = {
      code: 'sideload_disabled',
      severity: 'error',
      subject: '--mcp-config',
      message: 'Claude discards --mcp-config.'
    }
    const unknownCode = {
      code: 'from_the_future',
      severity: 'error',
      subject: 'x',
      message: 'Something new.'
    } as unknown as AgentProfilePreflightFinding
    expect(agentProfilePreflightText(withoutServer, GERMAN)).toBe(withoutServer.message)
    expect(agentProfilePreflightText(withoutFlags, GERMAN)).toBe(withoutFlags.message)
    expect(agentProfilePreflightText(unknownCode, GERMAN)).toBe('Something new.')
  })
})
