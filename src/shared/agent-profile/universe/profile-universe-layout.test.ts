import { describe, expect, it } from 'vitest'
import type {
  AgentProfileEditorEntry,
  ProfileWeightReading
} from '../editor/agent-profile-editor-types'
import { buildProfileUniverse } from './profile-universe'
import { allocateWholePercents, layoutUniverse, NODE_BUDGET } from './profile-universe-layout'

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0)

describe('allocateWholePercents', () => {
  it('always adds up to exactly 100', () => {
    for (const weights of [[1, 1, 1], [3, 1], [0.1, 0.2, 0.3, 0.4], [7], [5, 0, null, 12, 9, 1]]) {
      expect(sum(allocateWholePercents(weights))).toBe(100)
    }
  })

  it('follows the weights and keeps a minimum for items with none', () => {
    expect(allocateWholePercents([300, 100])).toEqual([75, 25])
    const [big, zero, unknown] = allocateWholePercents([1000, 0, null])
    expect(big).toBe(98)
    expect([zero, unknown]).toEqual([1, 1])
  })

  it('splits evenly when nothing is known', () => {
    expect(allocateWholePercents([null, null, null, null])).toEqual([25, 25, 25, 25])
    expect(allocateWholePercents([0, 0, 0])).toEqual([34, 33, 33])
  })

  it('stays within two points of the true share while honouring the minimum', () => {
    const weights = [5200, 1500, 800, 120, 40]
    const total = sum(weights)
    allocateWholePercents(weights).forEach((percent, index) => {
      expect(Math.abs(percent - (weights[index] / total) * 100)).toBeLessThanOrEqual(2)
    })
  })

  it('still adds up to 100 for more items than whole percents', () => {
    expect(sum(allocateWholePercents(Array.from({ length: 150 }, () => 1)))).toBe(100)
  })
})

const plugin = (id: string, mcpServers: string[] = []) => ({
  id,
  name: id.split('@')[0],
  scope: 'user' as const,
  enabled: true,
  mcpServers
})

function reading(tokens: Record<string, number>): ProfileWeightReading {
  return {
    inventory: { plugins: Object.keys(tokens).map((id) => plugin(id)), workspaceMcpServers: [] },
    measurements: tokens,
    pending: [],
    failed: []
  }
}

const entry = (id: string, plugins: string[], group?: string): AgentProfileEditorEntry => ({
  origin: 'local',
  editability: { kind: 'editable' },
  digest: `d-${id}`,
  profile: { id, name: id, enabledPlugins: plugins, ...(group ? { group } : {}) }
})

describe('layoutUniverse', () => {
  const entries = [
    entry('big', ['a@m', 'b@m'], 'One'),
    entry('small', ['b@m'], 'One'),
    entry('other', ['c@m'], 'Two')
  ]

  it('makes every level add up to 100 and sizes areas by weight', () => {
    const layout = layoutUniverse(
      buildProfileUniverse({ entries, reading: reading({ 'a@m': 6000, 'b@m': 1500, 'c@m': 500 }) })
    )
    expect(sum(layout.roles.map((role) => role.heightPct))).toBe(100)
    for (const role of layout.roles) {
      expect(sum(role.rows.map((row) => row.heightPct))).toBe(100)
      for (const row of role.rows) {
        expect(sum(row.profiles.map((profile) => profile.widthPct))).toBe(100)
        for (const profile of row.profiles) {
          expect(sum(profile.tiles.map((tile) => tile.heightPct))).toBe(100)
        }
      }
    }
    const [one, two] = layout.roles
    expect(one.heightPct).toBeGreaterThan(two.heightPct)
    const [big, small] = one.rows[0].profiles
    expect(big.widthPct).toBeGreaterThan(small.widthPct)
  })

  it('gives unmeasured plugins a visible area', () => {
    const layout = layoutUniverse(
      buildProfileUniverse({
        entries: [entry('p', ['a@m', 'b@m'])],
        reading: {
          ...reading({ 'a@m': 900, 'b@m': 0 }),
          measurements: { 'a@m': 900 },
          pending: ['b@m']
        }
      })
    )
    const tiles = layout.roles[0].rows[0].profiles[0].tiles
    expect(tiles.map((tile) => tile.heightPct)).toEqual([99, 1])
  })

  it('draws a thin plugin tile without a label, so its text never spills over the border', () => {
    const three = ['p1', 'p2', 'p3'].map((id) => entry(id, ['big@m', 'thin@m'], 'One'))
    const layout = layoutUniverse(
      buildProfileUniverse({ entries: three, reading: reading({ 'big@m': 24000, 'thin@m': 700 }) })
    )
    for (const profile of layout.roles[0].rows[0].profiles) {
      const [big, thin] = profile.tiles
      expect(thin.heightPct).toBe(3)
      expect(thin.label).toBe('none')
      expect(big.label).not.toBe('none')
    }
  })

  it('draws equal areas and no plugin level without a reading', () => {
    const layout = layoutUniverse(buildProfileUniverse({ entries, reading: null }))
    expect(layout.roles.map((role) => role.heightPct)).toEqual([50, 50])
    const profiles = layout.roles.flatMap((role) => role.rows.flatMap((row) => row.profiles))
    expect(profiles.map((profile) => profile.widthPct)).toEqual([50, 50, 100])
    expect(profiles.every((profile) => profile.tiles.length === 0)).toBe(true)
  })

  it('keeps the order whatever the weights do', () => {
    const order = (tokens: Record<string, number>) =>
      layoutUniverse(buildProfileUniverse({ entries, reading: reading(tokens) })).roles.flatMap(
        (role) => role.rows.flatMap((row) => row.profiles.map((profile) => profile.profileId))
      )
    expect(order({ 'a@m': 1, 'b@m': 1, 'c@m': 9000 })).toEqual(
      order({ 'a@m': 9000, 'b@m': 1, 'c@m': 1 })
    )
  })

  it('folds plugins beyond the cap into one "more" tile', () => {
    const ids = Array.from({ length: 12 }, (_, index) => `p${String(index).padStart(2, '0')}@m`)
    const layout = layoutUniverse(
      buildProfileUniverse({
        entries: [entry('p', ids)],
        reading: reading(Object.fromEntries(ids.map((id) => [id, 100])))
      })
    )
    const profile = layout.roles[0].rows[0].profiles[0]
    expect(profile.tiles).toHaveLength(9)
    expect(profile.tiles[8]).toMatchObject({ kind: 'more', count: 4 })
    expect(profile.hiddenPlugins).toBe(4)
  })

  it('wraps profiles into rows of at most four and hides those past twelve', () => {
    const many = Array.from({ length: 14 }, (_, index) => entry(`p${index}`, [], 'Big'))
    const layout = layoutUniverse(buildProfileUniverse({ entries: many, reading: reading({}) }))
    const [role] = layout.roles
    expect(role.rows.map((row) => row.profiles.length)).toEqual([4, 4, 4])
    expect(role.hiddenProfiles).toBe(2)
  })

  it('stays under the node budget for a very large catalog', () => {
    const ids = Array.from({ length: 12 }, (_, index) => `p${index}@m`)
    const many = Array.from({ length: 400 }, (_, index) =>
      entry(`q${index}`, ids, `Role ${index % 40}`)
    )
    const layout = layoutUniverse(
      buildProfileUniverse({
        entries: many,
        reading: reading(Object.fromEntries(ids.map((id) => [id, 100])))
      })
    )
    expect(layout.nodeCount).toBeLessThanOrEqual(NODE_BUDGET)
  })
})
