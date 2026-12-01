// The editor and universe catalogs (M, U) for the solar-system panel. messages.ts and
// universe-messages.ts read the language through `orca` (components module), which an HTML panel does
// not have; here the language comes from `window.orca.locale`, so the panel follows Orca's UI language
// like the other two. Its own texts (solar-messages.ts) stay English.
import type { OrcaFrameApi } from 'orca/frame'
import type { AgentProfilePreflightFinding } from '../../../src/shared/agent-profile/agent-profile-preflight'
import { agentProfilePreflightText } from '../../../src/shared/agent-profile/agent-profile-preflight-text'
import { localizedCatalog } from './locale'
import { MESSAGES_DE } from './messages-de'
import { MESSAGES_EN, type Messages } from './messages-en'
import { UNIVERSE_DE } from './universe-messages-de'
import { UNIVERSE_EN, type UniverseMessages } from './universe-messages-en'

const frameLocale = (): string | undefined =>
  (globalThis as { orca?: OrcaFrameApi }).orca?.locale ?? globalThis.navigator?.language

export const formatTokens = (tokens: number, locale: string): string =>
  new Intl.NumberFormat(locale).format(Math.round(tokens))

export const M: Messages = localizedCatalog({ en: MESSAGES_EN, de: MESSAGES_DE }, frameLocale)
export const U: UniverseMessages = localizedCatalog(
  { en: UNIVERSE_EN, de: UNIVERSE_DE },
  frameLocale
)

/** One preflight finding in the frame's language; main's English text when it sends no values for it. */
export const findingText = (finding: AgentProfilePreflightFinding): string =>
  agentProfilePreflightText(finding, U.finding)
