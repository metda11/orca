import { isSafeAgentProfileId } from '../claude-profile-files'

const MAX_ID_LENGTH = 64

function slugOf(base: string): string {
  if (isSafeAgentProfileId(base)) {
    return base
  }
  const folded = base
    .replace(/ä/gi, (c) => (c === 'ä' ? 'ae' : 'Ae'))
    .replace(/ö/gi, (c) => (c === 'ö' ? 'oe' : 'Oe'))
    .replace(/ü/gi, (c) => (c === 'ü' ? 'ue' : 'Ue'))
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return folded || 'profile'
}

/**
 * An id that is safe and not in `taken`. Without `suffix` the plain slug comes first (`name`, `name-2`);
 * with it the suffix is always present (`name-copy`, `name-copy-2`). The base gives way, never the suffix.
 */
export function freshAgentProfileId(
  base: string,
  taken: ReadonlySet<string>,
  suffix?: string
): string {
  const slug = slugOf(base)
  for (let n = 1; ; n += 1) {
    const tail = `${suffix ? `-${suffix}` : ''}${n === 1 ? '' : `-${n}`}`
    const candidate = `${slug.slice(0, MAX_ID_LENGTH - tail.length)}${tail}`
    if (!taken.has(candidate)) {
      return candidate
    }
  }
}

/** A deep copy under a new id and name; the account link is never carried over. */
export function copyAgentProfileForEditing<
  P extends { id: string; name: string; accountId?: string }
>(source: P, takenIds: ReadonlySet<string>): Omit<P, 'accountId'> {
  const { accountId: _accountId, ...rest } = structuredClone(source)
  return {
    ...rest,
    id: freshAgentProfileId(source.id, takenIds, 'copy'),
    name: `${source.name} (copy)`
  }
}
