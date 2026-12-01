import type { AgentProfilePreflightFinding } from '../agent-profile-preflight'

/** Why main did not run the preflight. The card already knows these from `decideProfileStart`. */
export type ProfilePreflightSkip = 'no_workspace' | 'unknown' | 'host_unsupported'

/** Main's answer to `claudePlugins.profilePreflight`: the same check a start runs, without starting. */
export type ProfilePreflightAnswer =
  | { status: 'checked'; findings: AgentProfilePreflightFinding[] }
  | { status: 'skipped'; reason: ProfilePreflightSkip }

/** What the card does with a preflight it got: errors close Start, warnings are only shown. */
export function preflightVerdict(findings: readonly AgentProfilePreflightFinding[]): {
  blocked: boolean
  errors: AgentProfilePreflightFinding[]
  warnings: AgentProfilePreflightFinding[]
} {
  const errors = findings.filter((finding) => finding.severity === 'error')
  const warnings = findings.filter((finding) => finding.severity !== 'error')
  return { blocked: errors.length > 0, errors, warnings }
}
