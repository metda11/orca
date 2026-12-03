import type { AgentProfileOrigin, DefaultProfileState } from '../agent-profile-catalog'
import { agentProfileDisplayFields, groupAgentProfileEntries } from '../agent-profile-display'
import type { ClaudeProfilePermissionMode } from '../agent-profile-types'
import type {
  AgentProfileEditorEntry,
  ProfileWeightReading,
  RedactedAgentProfile
} from '../editor/agent-profile-editor-types'
import { pluginMeasurementStatus } from '../editor/agent-profile-switch-rows'
import { weighProfileContext } from '../profile-context-weight'

/** `unknown`: no reading at all, so nothing is measured; `unmeasurable`: the meter never measures this plugin. */
export type UniversePluginState = 'measured' | 'pending' | 'failed' | 'unmeasurable' | 'unknown'

export type UniversePlugin = {
  id: string
  name: string
  /** Null when not measured, which is not the same as 0. */
  tokens: number | null
  state: UniversePluginState
  /** Organization-synced: loads in every profile unless Claude's own settings switch it off. */
  synced: boolean
  /** Profiles on the whole map that load this plugin. */
  sharedCount: number
  /** Profiles of the same role that load it. */
  sharedInRole: number
  /** Loaded by two or more profiles; a synced plugin never counts, it would colour everything. */
  shared: boolean
}

export type UniverseTokens = { measured: number; estimated: number; total: number }

export type UniverseProfile = {
  id: string
  name: string
  origin: AgentProfileOrigin
  defaultState?: DefaultProfileState
  shadowsLocal?: boolean
  /** Central and default profiles: the editor only shows them. */
  editable: boolean
  accountLinked: boolean
  /** `agentProfileDigest` of the stored profile; a start names it so a changed profile is not started by mistake. */
  digest: string
  description?: string
  permissionsNote?: string
  model: string | null
  permissionMode: ClaudeProfilePermissionMode | null
  allowedTools: number
  disallowedTools: number
  /** Null without a reading. */
  tokens: UniverseTokens | null
  /** Some plugin of the profile is still being measured: `tokens.measured` is a lower bound. */
  lowerBound: boolean
  /** Plugins whose measurement failed or never happens; they add nothing to the number. */
  unmeasured: number
  unknownPlugins: string[]
  unmeasuredPluginDirs: number
  /** No plugin list: the profile loads whatever the account has enabled. */
  implicitPlugins: boolean
  plugins: UniversePlugin[]
  /** Plugin names this profile switches off; null when that is not known. */
  switchesOff: string[] | null
  mcp: { count: number; tokens: number } | null
  /** Strict scope: only the profile's own servers load. */
  mcpStrict: boolean
  mcpServerNames: string[]
}

export type UniverseRole = {
  key: string
  /** Null for the profiles without a group. */
  label: string | null
  tokens: number | null
  lowerBound: boolean
  profiles: UniverseProfile[]
}

export type UniverseSharedPlugin = { id: string; name: string; count: number }

export type ProfileUniverse = {
  roles: UniverseRole[]
  sharedPlugins: UniverseSharedPlugin[]
  /** False without a reading: every area is equal and no plugin level is drawn. */
  weighed: boolean
  /** A measurement is still running, so the map is worth asking again. */
  polling: boolean
}

const nameOfPluginId = (id: string): string => id.split('@')[0] || id

/** The editor's catalog keeps MCP server names only; weighing counts keys, so a placeholder per name stands in. */
function weighable(profile: RedactedAgentProfile) {
  return {
    ...(profile.enabledPlugins ? { enabledPlugins: profile.enabledPlugins } : {}),
    ...(profile.pluginDirs ? { pluginDirs: profile.pluginDirs } : {}),
    ...(profile.mcpServerNames
      ? { mcpServers: Object.fromEntries(profile.mcpServerNames.map((name) => [name, {}])) }
      : {})
  }
}

type DraftPlugin = Omit<UniversePlugin, 'sharedCount' | 'sharedInRole' | 'shared'>
type DraftProfile = Omit<UniverseProfile, 'plugins'> & { plugins: DraftPlugin[] }

function buildProfile(
  entry: AgentProfileEditorEntry,
  reading: ProfileWeightReading | null
): DraftProfile {
  const { profile } = entry
  const display = agentProfileDisplayFields(entry)
  const base = {
    id: profile.id,
    name: profile.name,
    origin: entry.origin,
    ...(entry.defaultState ? { defaultState: entry.defaultState } : {}),
    ...(entry.shadowsLocal ? { shadowsLocal: true } : {}),
    editable: entry.editability.kind === 'editable',
    accountLinked: profile.accountId !== undefined,
    digest: entry.digest,
    ...(display.description ? { description: display.description } : {}),
    ...(display.permissionsNote ? { permissionsNote: display.permissionsNote } : {}),
    model: profile.model ?? null,
    permissionMode: profile.permissionMode ?? null,
    allowedTools: profile.allowedTools?.length ?? 0,
    disallowedTools: profile.disallowedTools?.length ?? 0,
    implicitPlugins: profile.enabledPlugins === undefined,
    mcpStrict: profile.mcpServerNames !== undefined,
    mcpServerNames: profile.mcpServerNames ?? [],
    unmeasuredPluginDirs: profile.pluginDirs?.length ?? 0
  }
  if (!reading) {
    // Without a reading only an explicit plugin list says what loads; an implicit one stays unknown.
    return {
      ...base,
      tokens: null,
      lowerBound: false,
      unmeasured: 0,
      unknownPlugins: [],
      plugins: (profile.enabledPlugins ?? [])
        .map((id): DraftPlugin => ({
          id,
          name: nameOfPluginId(id),
          tokens: null,
          state: 'unknown',
          synced: false
        }))
        .sort(byName),
      switchesOff: null,
      mcp: null
    }
  }

  const weight = weighProfileContext(weighable(profile), reading.inventory, reading.measurements)
  const installed = new Map(reading.inventory.plugins.map((plugin) => [plugin.id, plugin]))
  const measuredTokens = new Map(
    weight.measured.plugins.map((plugin) => [plugin.id, plugin.tokens])
  )
  const activeIds = [...weight.measured.plugins.map((plugin) => plugin.id), ...weight.pending]
  const plugins = activeIds
    .map((id): DraftPlugin => {
      const plugin = installed.get(id)
      const tokens = measuredTokens.get(id)
      const status = pluginMeasurementStatus(id, reading)
      return {
        id,
        name: plugin?.name ?? nameOfPluginId(id),
        tokens: tokens ?? null,
        state:
          tokens !== undefined
            ? 'measured'
            : status === 'measuring'
              ? 'pending'
              : status === 'failed'
                ? 'failed'
                : 'unmeasurable',
        synced: plugin?.scope === 'synced'
      }
    })
    .sort(byName)
  const chosen = profile.enabledPlugins ? new Set(profile.enabledPlugins) : null
  return {
    ...base,
    tokens: {
      measured: weight.measured.tokens,
      estimated: weight.estimated.tokens,
      total: weight.measured.tokens + weight.estimated.tokens
    },
    lowerBound: plugins.some((plugin) => plugin.state === 'pending'),
    unmeasured: plugins.filter(
      (plugin) => plugin.state === 'failed' || plugin.state === 'unmeasurable'
    ).length,
    unknownPlugins: weight.unknownPlugins,
    plugins,
    switchesOff: chosen
      ? reading.inventory.plugins
          .filter((plugin) => plugin.enabled && plugin.scope !== 'synced' && !chosen.has(plugin.id))
          .map((plugin) => plugin.name)
          .sort()
      : [],
    mcp: { count: weight.estimated.mcpServers.length, tokens: weight.estimated.tokens }
  }
}

function byName(a: { name: string; id: string }, b: { name: string; id: string }): number {
  return a.name === b.name ? compare(a.id, b.id) : compare(a.name, b.name)
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

const sumOrNull = (values: readonly (number | null)[]): number | null =>
  values.some((value) => value === null) ? null : values.reduce<number>((a, b) => a + (b ?? 0), 0)

/**
 * The map's data: roles, their profiles, each profile's plugins with the tokens they weigh, and
 * which plugins several profiles load. Pure and independent of the weights for the order: roles
 * and profiles keep the catalog's order, so a measurement arriving never moves a tile.
 * `reading === null` (no weights at all) leaves every number null, never 0.
 */
export function buildProfileUniverse(args: {
  entries: readonly AgentProfileEditorEntry[]
  reading: ProfileWeightReading | null
}): ProfileUniverse {
  const { reading } = args
  const groups = groupAgentProfileEntries(args.entries)
  const built = groups.map((group) => ({
    group,
    profiles: group.entries.map((entry) => buildProfile(entry, reading))
  }))

  const countAll = new Map<string, number>()
  const countByRole = built.map(({ profiles }) => {
    const roleCounts = new Map<string, number>()
    for (const profile of profiles) {
      for (const plugin of profile.plugins) {
        countAll.set(plugin.id, (countAll.get(plugin.id) ?? 0) + 1)
        roleCounts.set(plugin.id, (roleCounts.get(plugin.id) ?? 0) + 1)
      }
    }
    return roleCounts
  })

  const roles = built.map(({ group, profiles }, index): UniverseRole => {
    const completed = profiles.map((profile): UniverseProfile => ({
      ...profile,
      plugins: profile.plugins.map((plugin) => {
        const sharedCount = countAll.get(plugin.id) ?? 1
        return {
          ...plugin,
          sharedCount,
          sharedInRole: countByRole[index].get(plugin.id) ?? 1,
          shared: !plugin.synced && sharedCount >= 2
        }
      })
    }))
    return {
      key: group.key,
      label: group.label,
      tokens: sumOrNull(completed.map((profile) => profile.tokens?.total ?? null)),
      lowerBound: completed.some((profile) => profile.lowerBound),
      profiles: completed
    }
  })

  const names = new Map<string, string>()
  for (const role of roles) {
    for (const profile of role.profiles) {
      for (const plugin of profile.plugins) {
        names.set(plugin.id, plugin.name)
      }
    }
  }
  const sharedPlugins = [...countAll]
    .filter(([id, count]) => count >= 2 && !isSynced(roles, id))
    .map(([id, count]) => ({ id, name: names.get(id) ?? nameOfPluginId(id), count }))
    .sort(byName)

  return {
    roles,
    sharedPlugins,
    weighed: reading !== null,
    polling: roles.some((role) =>
      role.profiles.some((profile) => profile.plugins.some((plugin) => plugin.state === 'pending'))
    )
  }
}

function isSynced(roles: readonly UniverseRole[], id: string): boolean {
  return roles.some((role) =>
    role.profiles.some((profile) =>
      profile.plugins.some((plugin) => plugin.id === id && plugin.synced)
    )
  )
}
