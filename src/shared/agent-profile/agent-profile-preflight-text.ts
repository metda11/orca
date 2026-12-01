import type {
  AgentProfilePreflightCode,
  AgentProfilePreflightFinding
} from './agent-profile-preflight'

/**
 * One wording per finding code, in one UI language (renderer i18n or the plugin's catalog). The values
 * are names, paths or flags, never a secret: `subject` as the finding has it, `server` for the `mcp_*`
 * codes, `flags` (comma-joined) for `sideload_disabled`. Positional, so the plugin's catalog test can
 * compare arities between languages.
 */
export type AgentProfilePreflightTexts = Record<
  AgentProfilePreflightCode,
  (subject: string, server: string, flags: string) => string
>

const CODES_NAMING_A_SERVER: ReadonlySet<AgentProfilePreflightCode> = new Set([
  'mcp_server_invalid',
  'mcp_env_unset',
  'mcp_script_missing',
  'mcp_tool_server_unknown',
  'mcp_tool_out_of_scope'
])

/**
 * A finding in the UI's language. Falls back to main's English `message` when the finding comes from
 * an Orca that does not send the code's values yet, or names a code this build does not know.
 */
export function agentProfilePreflightText(
  finding: AgentProfilePreflightFinding,
  texts: AgentProfilePreflightTexts
): string {
  if (!Object.hasOwn(texts, finding.code)) {
    return finding.message
  }
  const server = finding.params?.server
  if (CODES_NAMING_A_SERVER.has(finding.code) && !server) {
    return finding.message
  }
  const flags = finding.params?.flags
  if (finding.code === 'sideload_disabled' && !flags?.length) {
    return finding.message
  }
  return texts[finding.code](finding.subject, server ?? '', (flags ?? []).join(', '))
}
