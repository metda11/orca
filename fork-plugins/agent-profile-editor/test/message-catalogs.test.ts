import { describe, expect, it } from 'vitest'
import { catalogLocale, localizedCatalog } from '../src/locale'
import { MESSAGES_DE } from '../src/messages-de'
import { MESSAGES_EN } from '../src/messages-en'
import { S, U } from '../src/solar-catalogs'
import { SOLAR_DE } from '../src/solar-messages-de'
import { SOLAR_EN } from '../src/solar-messages-en'
import { UNIVERSE_DE } from '../src/universe-messages-de'
import { UNIVERSE_EN } from '../src/universe-messages-en'

type Shape = string | number | { [key: string]: Shape }

// Keys, and for a text function its arity, so a German entry cannot drop an argument.
function shapeOf(value: unknown): Shape {
  if (typeof value === 'function') {
    return value.length
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, shapeOf(entry)])
    )
  }
  return 'text'
}

function texts(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value]
  }
  if (typeof value === 'function') {
    return [String(value(2, '2', '2'))]
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(texts)
  }
  return []
}

describe('profile plugin catalogs', () => {
  it('picks German for every de tag and English otherwise', () => {
    for (const tag of ['de', 'de-DE', 'de-AT', 'de-CH', 'DE-ch', 'de_DE.UTF-8']) {
      expect(catalogLocale(tag)).toBe('de')
    }
    for (const tag of ['en-US', 'en', 'fr', 'dev', 'des', '', undefined, null, 42]) {
      expect(catalogLocale(tag)).toBe('en')
    }
  })

  it('has the same keys and text arities in German and English', () => {
    expect(shapeOf(MESSAGES_DE)).toEqual(shapeOf(MESSAGES_EN))
    expect(shapeOf(UNIVERSE_DE)).toEqual(shapeOf(UNIVERSE_EN))
    expect(shapeOf(SOLAR_DE)).toEqual(shapeOf(SOLAR_EN))
  })

  it('keeps no English sentence in the German catalogs', () => {
    const english = new Set([...texts(MESSAGES_EN), ...texts(UNIVERSE_EN), ...texts(SOLAR_EN)])
    // Words both languages share (names, symbols) may stay equal; sentences may not. A text made only
    // of its arguments ("2, 2, 2") has no words to translate.
    const leftovers = [...texts(MESSAGES_DE), ...texts(UNIVERSE_DE), ...texts(SOLAR_DE)].filter(
      (text) =>
        english.has(text) &&
        text.includes(' ') &&
        /\p{L}/u.test(text) &&
        !/^(?:Plugin|\+)/.test(text)
    )
    expect(leftovers).toEqual([])
  })

  it('shows the solar panel in the frame language, its own texts and the shared ones alike', () => {
    const frame = globalThis as { orca?: { locale: string } }
    try {
      frame.orca = { locale: 'de-DE' }
      expect(S.title).toBe('Profil-Sonnensystem')
      expect(S.sun.profiles(4)).toBe('4 Profile')
      expect(S.card.close).toBe('Schließen')
      expect(U.refresh).toBe('Aktualisieren')
      frame.orca = { locale: 'en-US' }
      expect(S.title).toBe('Profile solar system')
      expect(S.sun.profiles(1)).toBe('1 profile')
      expect(U.refresh).toBe('Refresh')
    } finally {
      delete frame.orca
    }
  })

  it('follows the locale on every read', () => {
    let locale: unknown = 'en-US'
    const catalog = localizedCatalog({ en: MESSAGES_EN, de: MESSAGES_DE }, () => locale)
    expect(catalog.save.save).toBe('Save')
    locale = 'de-DE'
    expect(catalog.save.save).toBe('Speichern')
    expect(catalog.weight.measuring(3)).toBe('3 Plugins werden gemessen')
    locale = undefined
    expect(catalog.reset.edited('x-edited')).toContain('x-edited')
    expect(catalog.save.save).toBe('Save')
  })
})
