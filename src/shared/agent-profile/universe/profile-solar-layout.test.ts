import { describe, expect, it } from 'vitest'
import type {
  AgentProfileEditorEntry,
  ProfileWeightReading
} from '../editor/agent-profile-editor-types'
import { buildProfileUniverse } from './profile-universe'
import { layoutSolarSystem, SATELLITE_BUDGET, SOLAR_VIEW_SIZE } from './profile-solar-layout'

const plugin = (id: string) => ({
  id,
  name: id.split('@')[0],
  scope: 'user' as const,
  enabled: true,
  mcpServers: []
})

function reading(tokens: Record<string, number>, pending: string[] = []): ProfileWeightReading {
  const measured = Object.fromEntries(
    Object.entries(tokens).filter(([id]) => !pending.includes(id))
  )
  return {
    inventory: { plugins: Object.keys(tokens).map(plugin), workspaceMcpServers: [] },
    measurements: measured,
    pending,
    failed: []
  }
}

const entry = (
  id: string,
  plugins: string[],
  group?: string,
  mcp: string[] = []
): AgentProfileEditorEntry => ({
  origin: 'local',
  editability: { kind: 'editable' },
  digest: `d-${id}`,
  profile: {
    id,
    name: id,
    enabledPlugins: plugins,
    ...(group ? { group } : {}),
    ...(mcp.length > 0 ? { mcpServerNames: mcp } : {})
  }
})

const area = (r: number) => Math.PI * r * r
const planets = (layout: ReturnType<typeof layoutSolarSystem>) =>
  layout.roles.flatMap((role) => role.planets)

describe('layoutSolarSystem', () => {
  const entries = [
    entry('big', ['a@m', 'b@m'], 'One'),
    entry('small', ['b@m'], 'One'),
    entry('other', ['c@m'], 'Two', ['srv'])
  ]
  const weights = { 'a@m': 6000, 'b@m': 1500, 'c@m': 500 }

  it('shows the same roles, profiles and plugins as the area map, in catalog order', () => {
    const universe = buildProfileUniverse({ entries, reading: reading(weights) })
    const layout = layoutSolarSystem(universe)
    expect(layout.roles.map((role) => role.label)).toEqual(universe.roles.map((r) => r.label))
    expect(planets(layout).map((planet) => planet.profileId)).toEqual(['big', 'small', 'other'])
    const big = planets(layout)[0]
    expect(big.satellites.map((s) => (s.kind === 'plugin' ? s.plugin.id : s.kind))).toEqual([
      'a@m',
      'b@m'
    ])
    const other = planets(layout)[2]
    expect(other.satellites.map((s) => s.kind)).toEqual(['plugin', 'mcp'])
  })

  it('sizes planet areas by context weight and keeps everything inside the view box', () => {
    const layout = layoutSolarSystem(buildProfileUniverse({ entries, reading: reading(weights) }))
    const [big, small] = planets(layout)
    expect(big.r).toBeGreaterThan(small.r)
    // Area, not radius, follows the weight (big 7500, small 1500 tokens), within rounding.
    expect(area(big.r) / area(small.r)).toBeCloseTo(7500 / 1500, 0)
    for (const planet of planets(layout)) {
      for (const body of [planet, ...planet.satellites]) {
        expect(body.x - body.r).toBeGreaterThanOrEqual(0)
        expect(body.y + body.r).toBeLessThanOrEqual(SOLAR_VIEW_SIZE)
      }
    }
  })

  it('never moves a planet when a measurement arrives', () => {
    const before = layoutSolarSystem(
      buildProfileUniverse({ entries, reading: reading(weights, ['a@m']) })
    )
    const after = layoutSolarSystem(buildProfileUniverse({ entries, reading: reading(weights) }))
    expect(planets(after).map(({ x, y }) => ({ x, y }))).toEqual(
      planets(before).map(({ x, y }) => ({ x, y }))
    )
  })

  it('draws equal planets and no satellites without a reading', () => {
    const layout = layoutSolarSystem(buildProfileUniverse({ entries, reading: null }))
    const radii = new Set(planets(layout).map((planet) => planet.r))
    expect(radii.size).toBe(1)
    expect(planets(layout).every((planet) => planet.satellites.length === 0)).toBe(true)
  })

  it('separates roles by sector and divider, and leaves a lone role undivided', () => {
    const layout = layoutSolarSystem(buildProfileUniverse({ entries, reading: reading(weights) }))
    expect(layout.dividers).toHaveLength(2)
    const [one, two] = layout.roles
    expect(one.endAngle).toBeLessThanOrEqual(two.startAngle)
    for (const role of layout.roles) {
      for (const planet of role.planets) {
        expect(planet.angle).toBeGreaterThan(role.startAngle)
        expect(planet.angle).toBeLessThan(role.endAngle)
      }
    }
    const lone = layoutSolarSystem(
      buildProfileUniverse({ entries: [entry('p', ['a@m'])], reading: reading(weights) })
    )
    expect(lone.dividers).toEqual([])
  })

  it('labels planets on one ring and moves to two rings without labels when crowded', () => {
    const few = layoutSolarSystem(buildProfileUniverse({ entries, reading: null }))
    expect(few.orbits).toHaveLength(1)
    expect(few.showLabels).toBe(true)
    const many = layoutSolarSystem(
      buildProfileUniverse({
        entries: Array.from({ length: 20 }, (_, i) => entry(`p${i}`, ['a@m'], `R${i % 3}`)),
        reading: reading(weights)
      })
    )
    expect(many.orbits).toHaveLength(2)
    expect(many.showLabels).toBe(false)
    expect(new Set(planets(many).map((planet) => planet.orbit)).size).toBe(2)
  })

  it('keeps neighbours on a ring from overlapping', () => {
    const layout = layoutSolarSystem(
      buildProfileUniverse({
        entries: Array.from({ length: 30 }, (_, i) => entry(`p${i}`, ['a@m', 'b@m', 'c@m'])),
        reading: reading(weights)
      })
    )
    const byOrbit = new Map<number, ReturnType<typeof planets>>()
    for (const planet of planets(layout)) {
      byOrbit.set(planet.orbit, [...(byOrbit.get(planet.orbit) ?? []), planet])
    }
    for (const ring of byOrbit.values()) {
      ring.forEach((planet, index) => {
        const next = ring[(index + 1) % ring.length]
        const extent = (p: typeof planet) =>
          Math.max(p.r, ...p.satellites.map((s) => Math.hypot(s.x - p.x, s.y - p.y) + s.r))
        expect(Math.hypot(next.x - planet.x, next.y - planet.y)).toBeGreaterThanOrEqual(
          extent(planet) + extent(next) - 1
        )
      })
    }
  })

  it('caps the satellites of a planet and of the whole drawing with a "+N" satellite', () => {
    const many = Array.from({ length: 20 }, (_, i) => `p${i}@m`)
    const tokens = Object.fromEntries(many.map((id) => [id, 100]))
    const one = layoutSolarSystem(
      buildProfileUniverse({ entries: [entry('p', many)], reading: reading(tokens) })
    )
    const planet = planets(one)[0]
    expect(planet.satellites).toHaveLength(12)
    expect(planet.satellites.at(-1)).toMatchObject({ kind: 'more', count: 9 })
    expect(planet.hiddenPlugins).toBe(9)

    const crowd = layoutSolarSystem(
      buildProfileUniverse({
        entries: Array.from({ length: 40 }, (_, i) => entry(`q${i}`, many)),
        reading: reading(tokens)
      })
    )
    const drawn = planets(crowd).reduce((sum, p) => sum + p.satellites.length, 0)
    expect(drawn).toBeLessThanOrEqual(SATELLITE_BUDGET)
  })

  it('draws an empty universe as just the sun', () => {
    const layout = layoutSolarSystem(buildProfileUniverse({ entries: [], reading: null }))
    expect(layout.roles).toEqual([])
    expect(layout.dividers).toEqual([])
  })
})
