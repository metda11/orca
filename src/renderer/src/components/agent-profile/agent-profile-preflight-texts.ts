import type { Translate } from '@/i18n/use-translate'
import type { AgentProfilePreflightTexts } from '../../../../shared/agent-profile/agent-profile-preflight-text'

/** The picker's wording of each preflight finding; main's English `message` stays for spawn errors and run records. */
export function agentProfilePreflightTexts(t: Translate): AgentProfilePreflightTexts {
  return {
    plugin_missing: (subject) =>
      t('agentProfile.preflight.pluginMissing', 'Plugin {{plugin}} is not installed here.', {
        plugin: subject
      }),
    plugin_folder_missing: (subject) =>
      t(
        'agentProfile.preflight.pluginFolderMissing',
        'Plugin {{plugin}} is installed, but its folder is gone from disk.',
        { plugin: subject }
      ),
    plugin_dir_missing: (subject) =>
      t('agentProfile.preflight.pluginDirMissing', 'Plugin folder {{path}} does not exist.', {
        path: subject
      }),
    mcp_server_invalid: (_subject, server) =>
      t(
        'agentProfile.preflight.mcpServerInvalid',
        'MCP server {{server}} has neither a command nor a url.',
        { server }
      ),
    mcp_env_unset: (subject, server) =>
      t(
        'agentProfile.preflight.mcpEnvUnset',
        "MCP server {{server}} reads {{variable}}, which is not set in Orca's environment.",
        { server, variable: subject }
      ),
    mcp_script_missing: (subject, server) =>
      t(
        'agentProfile.preflight.mcpScriptMissing',
        'MCP server {{server}} starts {{script}}, which does not exist.',
        { server, script: subject }
      ),
    mcp_tool_server_unknown: (subject, server) =>
      t(
        'agentProfile.preflight.mcpToolServerUnknown',
        'Tool {{tool}} names MCP server {{server}}, which is not defined anywhere this start can see.',
        { server, tool: subject }
      ),
    mcp_tool_out_of_scope: (subject, server) =>
      t(
        'agentProfile.preflight.mcpToolOutOfScope',
        "Tool {{tool}} names MCP server {{server}}, which this profile's strict MCP scope does not load.",
        { server, tool: subject }
      ),
    agent_unknown: (subject) =>
      t(
        'agentProfile.preflight.agentUnknown',
        '--agent {{agent}} names no agent this start can load.',
        {
          agent: subject
        }
      ),
    sideload_disabled: (_subject, _server, flags) =>
      t(
        'agentProfile.preflight.sideloadDisabled',
        "Your organization's managed settings (disableSideloadFlags) make Claude discard {{flags}}.",
        { flags }
      )
  }
}
