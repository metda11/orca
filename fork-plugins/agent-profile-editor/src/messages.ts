// Every text the editor panel shows, in Orca's UI language: German for `de`, English otherwise. The
// plugin has no access to Orca's translations, so it carries its own catalogs (messages-en.ts,
// messages-de.ts).
import { localizedCatalog } from './locale'
import { MESSAGES_DE } from './messages-de'
import { MESSAGES_EN, type Messages } from './messages-en'
import { env } from './orca-api'

export const formatTokens = (tokens: number, locale: string): string =>
  new Intl.NumberFormat(locale).format(Math.round(tokens))

/** Orca's UI language; undefined where no panel runtime is around (a request handler, a test). */
export function uiLocale(): string | undefined {
  try {
    return env.locale
  } catch {
    return undefined
  }
}

export const M: Messages = localizedCatalog({ en: MESSAGES_EN, de: MESSAGES_DE }, uiLocale)
