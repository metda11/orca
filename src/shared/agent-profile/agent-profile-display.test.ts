import { describe, expect, it } from 'vitest'
import type { AgentProfileCatalogEntry } from './agent-profile-catalog'
import {
  agentProfileDisplayFields,
  groupAgentProfileEntries,
  readProfileText
} from './agent-profile-display'

function entry(id: string, group?: string): AgentProfileCatalogEntry {
  return {
    profile: { id, name: id, ...(group === undefined ? {} : { group }) },
    origin: 'local',
    readOnly: false
  }
}

describe('groupAgentProfileEntries', () => {
  it('merges spellings of one group and shows the first', () => {
    const groups = groupAgentProfileEntries([
      entry('a', 'Review'),
      entry('b', ' review '),
      entry('c', 'REVIEW')
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ key: 'review', label: 'Review' })
    expect(groups[0]?.entries.map((e) => e.profile.id)).toEqual(['a', 'b', 'c'])
  })

  it('puts profiles without a group last, even next to a group called "No group"', () => {
    const groups = groupAgentProfileEntries([
      entry('x'),
      entry('y', '   '),
      entry('z', 'No group'),
      entry('a', 'Alpha')
    ])
    expect(groups.map((g) => g.label)).toEqual(['Alpha', 'No group', null])
    expect(groups[2]?.entries.map((e) => e.profile.id)).toEqual(['x', 'y'])
  })

  it('orders groups alphabetically and keeps catalog order inside', () => {
    const groups = groupAgentProfileEntries([
      entry('1', 'Zeta'),
      entry('2', 'alpha'),
      entry('3', 'Zeta'),
      entry('4', 'Alpha')
    ])
    expect(groups.map((g) => g.key)).toEqual(['alpha', 'zeta'])
    expect(groups[1]?.entries.map((e) => e.profile.id)).toEqual(['1', '3'])
  })
})

describe('readProfileText', () => {
  it('accepts only non-blank strings', () => {
    expect(readProfileText(5)).toBeUndefined()
    expect(readProfileText({})).toBeUndefined()
    expect(readProfileText('')).toBeUndefined()
    expect(readProfileText('  ')).toBeUndefined()
    expect(readProfileText(' x ')).toBe('x')
  })
})

describe('agentProfileDisplayFields', () => {
  const templates = [{ id: 't', name: 'T', group: 'Orca', description: 'Template text.' }]
  it('lends template texts to an outdated default copy only', () => {
    const copy = { profile: { id: 't', name: 'T' }, readOnly: false } as const
    expect(
      agentProfileDisplayFields({ ...copy, origin: 'default', defaultState: 'outdated' }, templates)
    ).toEqual({ group: 'Orca', description: 'Template text.' })
    expect(
      agentProfileDisplayFields({ ...copy, origin: 'default', defaultState: 'edited' }, templates)
    ).toEqual({})
    expect(agentProfileDisplayFields({ ...copy, origin: 'local' }, templates)).toEqual({})
  })
})
