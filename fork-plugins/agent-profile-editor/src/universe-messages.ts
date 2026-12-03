// Every text of the profile universe panel, in Orca's UI language: German for `de`, English
// otherwise (universe-messages-en.ts, universe-messages-de.ts), like the editor's messages.ts.
import type { AgentProfileCatalogWarning } from '../../../src/shared/agent-profile/agent-profile-catalog'
import type { AgentProfilePreflightFinding } from '../../../src/shared/agent-profile/agent-profile-preflight'
import { agentProfilePreflightText } from '../../../src/shared/agent-profile/agent-profile-preflight-text'
import type { ProfileStartFailureCode } from '../../../src/shared/agent-profile/universe/profile-start-answer'
import { profileStartFailureText } from '../../../src/shared/agent-profile/universe/profile-start-failure-text'
import type { UniverseStartAnswer } from '../../../src/shared/agent-profile/universe/universe-answers'
import { localizedCatalog } from './locale'
import { uiLocale } from './messages'
import { UNIVERSE_DE } from './universe-messages-de'
import { UNIVERSE_EN, type UniverseMessages } from './universe-messages-en'

export { formatTokens } from './messages'

export type StartFailureCode = Extract<UniverseStartAnswer, { ok: false }>['code']

export const U: UniverseMessages = localizedCatalog({ en: UNIVERSE_EN, de: UNIVERSE_DE }, uiLocale)

/** One central folder warning, in words; paths and file names only, never file contents. */
export function centralWarningText(warning: AgentProfileCatalogWarning): string {
  switch (warning.code) {
    case 'central_folder_unreadable':
      return U.central.unreadable(warning.path)
    case 'central_folder_writable_by_others':
      return U.central.writable(warning.path)
    case 'central_profile_invalid':
      return U.central.invalid(warning.file)
    case 'central_profile_duplicate_id':
      return U.central.duplicate(warning.file, warning.id)
  }
}

/** One preflight finding in the UI language; main's English text when it sends no values for it. */
export function findingText(finding: AgentProfilePreflightFinding): string {
  return agentProfilePreflightText(finding, U.finding)
}

/** Why a start did not happen, in the UI language; main's English only for a code this build does not know. */
export function startFailureText(answer: Extract<UniverseStartAnswer, { ok: false }>): string {
  return profileStartFailureText(answer, U.start)
}

/** Why Start is closed before the press, in words. Only reasons the map can know. */
export function startBlockedText(code: ProfileStartFailureCode): string | null {
  switch (code) {
    case 'no_workspace':
    case 'unknown':
    case 'stale':
    case 'host_unsupported':
    case 'account_unsupported':
      return U.start.refused[code]
    default:
      return null
  }
}
