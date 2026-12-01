import type { ProfileUniverse, UniversePlugin } from './profile-universe'

/** The panel's Box tiles take whole percents of their parent and nothing finer. */
const WHOLE = 100

/**
 * Splits 100 into whole percents in proportion to `weights` (largest remainder, so the sum is exactly
 * 100). An item with no weight (0 or null) still gets `min`, so it stays visible and clickable.
 */
export function allocateWholePercents(
  weights: readonly (number | null)[],
  options: { min?: number } = {}
): number[] {
  const count = weights.length
  if (count === 0) {
    return []
  }
  // More items than whole percents: a minimum is impossible, so only the split stays exact.
  const min = count * (options.min ?? 1) <= WHOLE ? (options.min ?? 1) : 0
  const raw = weights.map((weight) => (weight !== null && weight > 0 ? weight : 0))
  const result = Array.from({ length: count }, () => 0)
  const fixed = new Set<number>()
  for (;;) {
    const free = raw.map((_, index) => index).filter((index) => !fixed.has(index))
    if (free.length === 0) {
      break
    }
    const remaining = WHOLE - fixed.size * min
    const total = free.reduce((sum, index) => sum + raw[index], 0)
    const share = (index: number): number =>
      total > 0 ? (remaining * raw[index]) / total : remaining / free.length
    const below = free.filter((index) => share(index) < min)
    // Never every free item: their shares add up to `remaining`, which holds `min` for each.
    if (below.length > 0) {
      for (const index of below) {
        fixed.add(index)
        result[index] = min
      }
      continue
    }
    const floors = free.map((index) => Math.floor(share(index)))
    let left = remaining - floors.reduce((sum, value) => sum + value, 0)
    const byRemainder = free
      .map((index, position) => ({ index, position, rest: share(index) - floors[position] }))
      .sort((a, b) => b.rest - a.rest || a.index - b.index)
    free.forEach((index, position) => {
      result[index] = floors[position]
    })
    for (const { index } of byRemainder) {
      if (left <= 0) {
        break
      }
      result[index] += 1
      left -= 1
    }
    break
  }
  return result
}

export type MapLabelMode = 'full' | 'compact' | 'none'

export type MapPluginTile =
  | { kind: 'plugin'; plugin: UniversePlugin; heightPct: number; label: MapLabelMode }
  | { kind: 'mcp'; count: number; tokens: number; heightPct: number; label: MapLabelMode }
  | { kind: 'more'; count: number; heightPct: number; label: MapLabelMode }

export type MapProfileTile = {
  profileId: string
  name: string
  widthPct: number
  label: MapLabelMode
  tiles: MapPluginTile[]
  /** Plugin tiles left out of the drawing; the table and the card still list them. */
  hiddenPlugins: number
}

export type MapRow = { heightPct: number; profiles: MapProfileTile[] }

export type MapRole = {
  key: string
  label: string | null
  heightPct: number
  rows: MapRow[]
  /** Profiles left out of the drawing; the table still lists them. */
  hiddenProfiles: number
  tokens: number | null
}

export type UniverseLayout = {
  heightPx: number
  roles: MapRole[]
  /** Rough count of drawn components, kept below the panel's tree limit. */
  nodeCount: number
}

export const MAX_PROFILES_PER_ROW = 4
/** The panel tree is limited to 5000 nodes; leave room for the toolbar, banner and table. */
export const NODE_BUDGET = 4000

type Caps = { profilesPerRole: number; plugins: number }
const CAP_STEPS: readonly Caps[] = [
  { profilesPerRole: 12, plugins: 8 },
  { profilesPerRole: 12, plugins: 3 },
  { profilesPerRole: 8, plugins: 0 },
  { profilesPerRole: 4, plugins: 0 }
]

function labelModeOf(areaShare: number): MapLabelMode {
  if (areaShare >= 0.025) {
    return 'full'
  }
  return areaShare >= 0.008 ? 'compact' : 'none'
}

/**
 * Rough pixel heights of the panel's chrome around the plugin tiles (estimates of the theme's
 * spacing, not measurements): the role box (border, padding, title line, gap), the gap between
 * stacked boxes, and a profile tile's own header and padding above its plugin stack.
 */
const ROLE_CHROME_PX = 32
const GAP_PX = 4
const PROFILE_CHROME_PX = 60
/** A plugin label needs one line of small text; a thinner tile draws without one, or it spills over its border. */
export const MIN_LABEL_HEIGHT_PX = 18

/** Area decides how much a label says; the tile's estimated height decides whether it fits at all. */
function pluginLabelOf(areaShare: number, heightPx: number): MapLabelMode {
  return heightPx < MIN_LABEL_HEIGHT_PX ? 'none' : labelModeOf(areaShare)
}

const NODES_PER_ROLE = 3
const NODES_PER_ROW = 1
/** The tile box, the list and the list item that names the profile, plus the plugin stack. */
const NODES_PER_PROFILE = 4
const NODES_PER_TILE = 2

type TileSource = {
  weight: number | null
  make: (heightPct: number, label: MapLabelMode) => MapPluginTile
}

function chunk<T>(items: readonly T[], perRow: number): T[][] {
  const rows: T[][] = []
  for (let index = 0; index < items.length; index += perRow) {
    rows.push(items.slice(index, index + perRow))
  }
  return rows
}

/** Profiles in balanced rows of at most MAX_PROFILES_PER_ROW. */
function rowsOf<T>(profiles: readonly T[]): T[][] {
  const rowCount = Math.max(1, Math.ceil(profiles.length / MAX_PROFILES_PER_ROW))
  return chunk(profiles, Math.max(1, Math.ceil(profiles.length / rowCount)))
}

function layoutWithCaps(universe: ProfileUniverse, caps: Caps): UniverseLayout {
  const { weighed } = universe
  let nodeCount = 0
  const shown = universe.roles.map((role) => {
    const profiles = role.profiles.slice(0, caps.profilesPerRole)
    return { role, profiles, rows: rowsOf(profiles) }
  })
  const weightOf = (tokens: number | null): number | null => (weighed ? tokens : null)
  const roleShares = allocateWholePercents(
    shown.map(({ profiles }) =>
      weighed ? profiles.reduce((sum, profile) => sum + (profile.tokens?.total ?? 0), 0) : null
    )
  )
  const rowTotal = shown.reduce((sum, { rows }) => sum + rows.length, 0)
  const heightPx = Math.min(960, Math.max(320, 140 + 90 * rowTotal + 40 * shown.length))
  const rolesPx = heightPx - GAP_PX * Math.max(0, shown.length - 1)
  const roles = shown.map(({ role, profiles, rows }, roleIndex): MapRole => {
    const roleShare = roleShares[roleIndex] / WHOLE
    const rowsPx = Math.max(
      0,
      rolesPx * roleShare - ROLE_CHROME_PX - GAP_PX * Math.max(0, rows.length - 1)
    )
    const rowHeights = allocateWholePercents(
      rows.map((row) =>
        weighed ? row.reduce((sum, profile) => sum + (profile.tokens?.total ?? 0), 0) : null
      )
    )
    nodeCount += NODES_PER_ROLE
    return {
      key: role.key,
      label: role.label,
      heightPct: roleShares[roleIndex],
      hiddenProfiles: role.profiles.length - profiles.length,
      tokens: role.tokens,
      rows: rows.map((row, rowIndex): MapRow => {
        const widths = allocateWholePercents(
          row.map((profile) => weightOf(profile.tokens?.total ?? null))
        )
        nodeCount += NODES_PER_ROW
        return {
          heightPct: rowHeights[rowIndex],
          profiles: row.map((profile, profileIndex): MapProfileTile => {
            const profileShare =
              roleShare * (rowHeights[rowIndex] / WHOLE) * (widths[profileIndex] / WHOLE)
            const stackPx = Math.max(0, rowsPx * (rowHeights[rowIndex] / WHOLE) - PROFILE_CHROME_PX)
            nodeCount += NODES_PER_PROFILE
            const sources: TileSource[] = []
            if (weighed) {
              for (const plugin of profile.plugins.slice(0, caps.plugins)) {
                sources.push({
                  weight: plugin.tokens,
                  make: (heightPct, label) => ({ kind: 'plugin', plugin, heightPct, label })
                })
              }
              const hidden = profile.plugins.slice(caps.plugins)
              if (hidden.length > 0) {
                sources.push({
                  weight: hidden.reduce((sum, plugin) => sum + (plugin.tokens ?? 0), 0),
                  make: (heightPct, label) => ({
                    kind: 'more',
                    count: hidden.length,
                    heightPct,
                    label
                  })
                })
              }
              const { mcp } = profile
              if (mcp && mcp.count > 0 && caps.plugins > 0) {
                sources.push({
                  weight: mcp.tokens,
                  make: (heightPct, label) => ({
                    kind: 'mcp',
                    count: mcp.count,
                    tokens: mcp.tokens,
                    heightPct,
                    label
                  })
                })
              }
            }
            const heights = allocateWholePercents(sources.map((source) => source.weight))
            nodeCount += sources.length * NODES_PER_TILE
            return {
              profileId: profile.id,
              name: profile.name,
              widthPct: widths[profileIndex],
              label: labelModeOf(profileShare),
              hiddenPlugins: weighed ? Math.max(0, profile.plugins.length - caps.plugins) : 0,
              tiles: sources.map((source, index) =>
                source.make(
                  heights[index],
                  pluginLabelOf(
                    profileShare * (heights[index] / WHOLE),
                    stackPx * (heights[index] / WHOLE)
                  )
                )
              )
            }
          })
        }
      })
    }
  })
  return {
    heightPx,
    roles,
    nodeCount
  }
}

/**
 * The area map as nested whole-percent tiles: roles stacked, profiles in rows, plugins stacked in a
 * profile. Area follows weight; the order never does (the catalog's order), so a measurement
 * arriving never moves a tile under the pointer. Without a reading every area is equal and the
 * plugin level is left out. Very large catalogs shed the plugin level, then profiles, to stay
 * under the panel's node limit.
 */
export function layoutUniverse(universe: ProfileUniverse): UniverseLayout {
  let layout = layoutWithCaps(universe, CAP_STEPS[0])
  for (const caps of CAP_STEPS.slice(1)) {
    if (layout.nodeCount <= NODE_BUDGET) {
      break
    }
    layout = layoutWithCaps(universe, caps)
  }
  return layout
}
