// Every text of the profile universe panel, in Orca's UI language: German for `de`, English
// otherwise (universe-messages-en.ts, universe-messages-de.ts), like the editor's messages.ts.
import type { ProfileStartFailureCode } from '../../../src/shared/agent-profile/universe/profile-start-answer'
import type { UniverseStartAnswer } from '../../../src/shared/agent-profile/universe/universe-answers'
import { localizedCatalog } from './locale'
import { uiLocale } from './messages'
import { UNIVERSE_DE } from './universe-messages-de'
import { UNIVERSE_EN, type UniverseMessages } from './universe-messages-en'

export { formatTokens } from './messages'

export type StartFailureCode = Extract<UniverseStartAnswer, { ok: false }>['code']

export const U: UniverseMessages = localizedCatalog({ en: UNIVERSE_EN, de: UNIVERSE_DE }, uiLocale)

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
