import type { ProfileUniverse, UniversePlugin, UniverseProfile } from './profile-universe'

/**
 * The solar-system view of the profile universe: the same data as the area map, drawn as a sun (the
 * account), roles as sectors around it, profiles as planets in their role's sector and the plugins a
 * profile loads as its satellites. Planet and satellite **area** is context weight, like the map's
 * tiles. Pure geometry in a square view box; the panel only turns it into SVG.
 *
 * Positions never depend on the weights: angles follow the catalog's order and the count of profiles,
 * so a measurement arriving only grows or shrinks a body and never moves it under the pointer.
 */

export const SOLAR_VIEW_SIZE = 1000
const CENTER = SOLAR_VIEW_SIZE / 2
const SUN_RADIUS = 48
/** One ring for a few profiles; two alternating rings once one would crowd. */
const SINGLE_RING = [290]
const TWO_RINGS = [235, 375]
const SINGLE_RING_MAX_PROFILES = 8
/** The thin arc on the rim that marks a role's sector. */
const ROLE_ARC_RADIUS = 488
const PLANET_MIN = 10
const PLANET_MAX = 52
const PLANET_EQUAL = 26
const SATELLITE_MIN = 3
const SATELLITE_MAX = 10
const SATELLITE_EQUAL = 5
const SATELLITE_GAP = 5
const LABEL_GAP = 10
/** Satellites drawn around one planet; the rest are one "+N" satellite. */
const SATELLITES_PER_PLANET = 12
/** Satellites on the whole drawing, so a big catalog stays light to render. */
export const SATELLITE_BUDGET = 240
/** A role gets this much of one profile's angle as empty space before it, so sectors read apart. */
const ROLE_GAP_SLOTS = 0.5

export type SolarPoint = { x: number; y: number }

export type SolarSatellite =
  | ({ kind: 'plugin'; plugin: UniversePlugin; r: number } & SolarPoint)
  | ({ kind: 'mcp'; count: number; tokens: number; r: number } & SolarPoint)
  | ({ kind: 'more'; count: number; r: number } & SolarPoint)

/** Where the name goes: centred under the planet and its satellites (the y of the text's top). */
export type SolarLabel = SolarPoint

export type SolarPlanet = SolarPoint & {
  profileId: string
  name: string
  r: number
  /** Radius of the ring the planet sits on. */
  orbit: number
  /** Radians, 0 = right, growing clockwise (SVG's y points down). */
  angle: number
  label: SolarLabel
  satellites: SolarSatellite[]
  /** Satellites (plugins, or the MCP estimate) left out of the drawing; the card still lists them. */
  hiddenPlugins: number
}

export type SolarRole = {
  key: string
  label: string | null
  /** Position in `universe.roles`, so the panel can pick the role's colour. */
  index: number
  startAngle: number
  endAngle: number
  /** SVG path of the rim arc for the sector. */
  arc: string
  planets: SolarPlanet[]
}

export type SolarLayout = {
  size: number
  center: SolarPoint
  sunRadius: number
  orbits: number[]
  /**
   * Names fit under the planets only on one ring; with more profiles the panel names a planet on
   * hover or focus (in the sun) and in the list.
   */
  showLabels: boolean
  roles: SolarRole[]
  /** Lines from the sun to the rim between two roles; empty with one role. */
  dividers: { from: SolarPoint; to: SolarPoint }[]
}

const round = (value: number): number => Math.round(value * 10) / 10

const polar = (radius: number, angle: number): SolarPoint => ({
  x: round(CENTER + radius * Math.cos(angle)),
  y: round(CENTER + radius * Math.sin(angle))
})

/** Radius whose area is in proportion to `value / max`, never below `min`. */
function areaRadius(value: number | null, max: number, min: number, top: number): number {
  if (value === null || value <= 0 || max <= 0) {
    return min
  }
  return round(Math.max(min, top * Math.sqrt(value / max)))
}

function arcPath(radius: number, start: number, end: number): string {
  const from = polar(radius, start)
  const to = polar(radius, end)
  const large = end - start > Math.PI ? 1 : 0
  return `M ${from.x} ${from.y} A ${radius} ${radius} 0 ${large} 1 ${to.x} ${to.y}`
}

type SatelliteDraft =
  | { kind: 'plugin'; plugin: UniversePlugin; weight: number | null }
  | { kind: 'mcp'; count: number; tokens: number; weight: number | null }

function satelliteDrafts(profile: UniverseProfile): SatelliteDraft[] {
  const drafts: SatelliteDraft[] = profile.plugins.map((plugin) => ({
    kind: 'plugin',
    plugin,
    weight: plugin.tokens
  }))
  if (profile.mcp && profile.mcp.count > 0) {
    drafts.push({
      kind: 'mcp',
      count: profile.mcp.count,
      tokens: profile.mcp.tokens,
      weight: profile.mcp.tokens
    })
  }
  return drafts
}

export function layoutSolarSystem(universe: ProfileUniverse): SolarLayout {
  const profiles = universe.roles.flatMap((role) => role.profiles)
  const count = profiles.length
  const orbits = count <= SINGLE_RING_MAX_PROFILES ? SINGLE_RING : TWO_RINGS
  const gaps = universe.roles.length > 1 ? universe.roles.length * ROLE_GAP_SLOTS : 0
  const slot = count > 0 ? (2 * Math.PI) / (count + gaps) : 0
  // Neighbours on the same ring are `orbits.length` slots apart; a body never reaches past half that chord.
  const chord =
    count > 1 ? 2 * orbits[0] * Math.sin(Math.min(Math.PI, slot * orbits.length) / 2) : Infinity
  const room = Math.max(PLANET_MIN + 2, chord / 2 - 2)
  const satelliteTop = Math.max(SATELLITE_MIN, Math.min(SATELLITE_MAX, room / 5))
  const planetTop = Math.max(
    PLANET_MIN,
    Math.min(PLANET_MAX, room - 2 * satelliteTop - SATELLITE_GAP)
  )
  const planetEqual = Math.min(PLANET_EQUAL, planetTop)

  const maxProfile = Math.max(0, ...profiles.map((profile) => profile.tokens?.total ?? 0))
  const maxSatellite = Math.max(
    0,
    ...profiles.flatMap((profile) => satelliteDrafts(profile).map((draft) => draft.weight ?? 0))
  )
  let budget = SATELLITE_BUDGET

  let cursor = -Math.PI / 2
  let position = 0
  const roles = universe.roles.map((role, index): SolarRole => {
    const startAngle = cursor
    if (universe.roles.length > 1) {
      cursor += slot * ROLE_GAP_SLOTS
    }
    const planets = role.profiles.map((profile): SolarPlanet => {
      const angle = cursor + slot / 2
      cursor += slot
      const orbit = orbits[position % orbits.length]
      position += 1
      const r = universe.weighed
        ? areaRadius(profile.tokens?.total ?? null, maxProfile, PLANET_MIN, planetTop)
        : planetEqual
      const center = polar(orbit, angle)

      const drafts = universe.weighed ? satelliteDrafts(profile) : []
      const allowed = Math.max(0, Math.min(SATELLITES_PER_PLANET, budget))
      const shown = drafts.length > allowed ? drafts.slice(0, Math.max(0, allowed - 1)) : drafts
      const hidden = drafts.length - shown.length
      // With the budget spent, a planet keeps no "+N" either: its card still lists every plugin.
      const more = hidden > 0 && allowed > 0
      budget -= shown.length + (more ? 1 : 0)
      const distance = r + SATELLITE_GAP + satelliteTop
      const total = shown.length + (more ? 1 : 0)
      const place = (slotIndex: number): SolarPoint => {
        // Start pointing away from the sun, so the first satellites never sit between planet and sun.
        const around = angle + (2 * Math.PI * slotIndex) / Math.max(1, total)
        return {
          x: round(center.x + distance * Math.cos(around)),
          y: round(center.y + distance * Math.sin(around))
        }
      }
      const satellites: SolarSatellite[] = shown.map((draft, slotIndex): SolarSatellite => {
        const radius = areaRadius(draft.weight, maxSatellite, SATELLITE_MIN, satelliteTop)
        const point = place(slotIndex)
        return draft.kind === 'plugin'
          ? { kind: 'plugin', plugin: draft.plugin, r: radius, ...point }
          : { kind: 'mcp', count: draft.count, tokens: draft.tokens, r: radius, ...point }
      })
      if (more) {
        satellites.push({
          kind: 'more',
          count: hidden,
          r: Math.min(SATELLITE_EQUAL, satelliteTop),
          ...place(shown.length)
        })
      }
      const reach = r + (satellites.length > 0 ? SATELLITE_GAP + 2 * satelliteTop : 0) + LABEL_GAP
      return {
        profileId: profile.id,
        name: profile.name,
        r,
        orbit,
        angle: round(angle * 1000) / 1000,
        ...center,
        label: { x: center.x, y: round(center.y + reach) },
        satellites,
        hiddenPlugins: hidden
      }
    })
    const endAngle = cursor
    return {
      key: role.key,
      label: role.label,
      index,
      startAngle,
      endAngle,
      arc: arcPath(
        ROLE_ARC_RADIUS,
        startAngle + 0.01,
        Math.max(startAngle + 0.02, endAngle - 0.01)
      ),
      planets
    }
  })

  return {
    size: SOLAR_VIEW_SIZE,
    center: { x: CENTER, y: CENTER },
    sunRadius: SUN_RADIUS,
    orbits: [...orbits],
    showLabels: orbits === SINGLE_RING,
    roles,
    dividers:
      roles.length > 1
        ? roles.map((role) => ({
            from: polar(SUN_RADIUS + 8, role.startAngle),
            to: polar(ROLE_ARC_RADIUS, role.startAngle)
          }))
        : []
  }
}
