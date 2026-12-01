// Which text catalog the panels show. Pure (no `orca` import), so the catalog test runs in vitest.

export type CatalogLocale = 'en' | 'de'

/** German for every `de` tag (`de`, `de-DE`, `de-AT`, `de-CH`, `de_DE.UTF-8`), English otherwise. */
export function catalogLocale(tag: unknown): CatalogLocale {
  return typeof tag === 'string' && /^de(?:[-_]|$)/i.test(tag) ? 'de' : 'en'
}

export const plural = (count: number, one: string, many: string): string =>
  count === 1 ? one : many

/**
 * A catalog whose texts follow `readLocale()` on every access. Read while rendering, so a switch of
 * Orca's UI language re-renders the panel with the other catalog.
 */
export function localizedCatalog<T extends object>(
  catalogs: Record<CatalogLocale, T>,
  readLocale: () => unknown
): T {
  return new Proxy(catalogs.en, {
    get: (_target, key) => Reflect.get(catalogs[catalogLocale(readLocale())], key)
  })
}
