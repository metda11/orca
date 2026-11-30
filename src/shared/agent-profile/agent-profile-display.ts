import type { AgentProfileCatalogEntry } from './agent-profile-catalog'
import type { ClaudeAgentProfile } from './agent-profile-types'
import { DEFAULT_AGENT_PROFILES } from './default-agent-profiles'

export type AgentProfileDisplayFields = {
  group?: string
  description?: string
  permissionsNote?: string
}

export type AgentProfileGroup<T> = {
  key: string
  /** The first spelling seen; null for the profiles without a group. */
  label: string | null
  entries: T[]
}

/** Local profiles pass through settings:set unchecked, so a display field is read defensively. */
export function readProfileText(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const text = value.trim()
  return text ? text : undefined
}

function fieldsOf(profile: ClaudeAgentProfile | undefined): AgentProfileDisplayFields {
  const group = readProfileText(profile?.group)
  const description = readProfileText(profile?.description)
  const permissionsNote = readProfileText(profile?.permissionsNote)
  return {
    ...(group === undefined ? {} : { group }),
    ...(description === undefined ? {} : { description }),
    ...(permissionsNote === undefined ? {} : { permissionsNote })
  }
}

/**
 * The texts a card shows. A default copy that is still the old template (`outdated`) has none of
 * the display fields yet, so it borrows them from the current template; an edited copy never does.
 */
export function agentProfileDisplayFields(
  entry: Pick<AgentProfileCatalogEntry, 'profile' | 'origin' | 'defaultState'>,
  templates: readonly ClaudeAgentProfile[] = DEFAULT_AGENT_PROFILES
): AgentProfileDisplayFields {
  const own = fieldsOf(entry.profile)
  if (entry.origin !== 'default' || entry.defaultState !== 'outdated') {
    return own
  }
  return {
    ...fieldsOf(templates.find((template) => template.id === entry.profile.id)),
    ...own
  }
}

function groupKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Profiles by role: alphabetical, unnamed last, catalog order kept inside a group. */
export function groupAgentProfileEntries<
  T extends Pick<AgentProfileCatalogEntry, 'profile' | 'origin' | 'defaultState'>
>(entries: readonly T[]): AgentProfileGroup<T>[] {
  const named = new Map<string, AgentProfileGroup<T>>()
  const unnamed: T[] = []
  for (const entry of entries) {
    const label = agentProfileDisplayFields(entry).group
    if (label === undefined) {
      unnamed.push(entry)
      continue
    }
    const key = groupKey(label)
    const group = named.get(key)
    if (group) {
      group.entries.push(entry)
    } else {
      named.set(key, { key, label, entries: [entry] })
    }
  }
  const groups = [...named.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  return unnamed.length ? [...groups, { key: '', label: null, entries: unnamed }] : groups
}
