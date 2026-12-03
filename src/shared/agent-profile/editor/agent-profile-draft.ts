import type { ClaudeAgentProfile, ClaudeProfileMcpServer } from '../agent-profile-types'
import type { WeighableInventory } from '../profile-context-weight'
import { freshAgentProfileId } from './agent-profile-copy'
import type {
  AgentProfileDraft,
  AgentProfileEditorFields,
  RedactedAgentProfile
} from './agent-profile-editor-types'
import type { McpServerSource } from './agent-profile-mcp-sources'
import type { NewMcpServerConfig } from './agent-profile-new-mcp-server'

type PluginRef = Pick<WeighableInventory, 'plugins'>

const unique = (values: readonly string[]): string[] => [...new Set(values)]

function trimmedOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

export function draftFromProfile(profile: RedactedAgentProfile): AgentProfileDraft {
  return {
    id: profile.id,
    name: profile.name,
    ...(profile.group === undefined ? {} : { group: profile.group }),
    ...(profile.description === undefined ? {} : { description: profile.description }),
    ...(profile.permissionsNote === undefined ? {} : { permissionsNote: profile.permissionsNote }),
    enabledPlugins: profile.enabledPlugins ? [...profile.enabledPlugins] : null,
    mcpServerNames: profile.mcpServerNames ? [...profile.mcpServerNames] : null,
    pluginDirs: [...(profile.pluginDirs ?? [])],
    profileMcpServerNames: [...(profile.mcpServerNames ?? [])]
  }
}

export function newAgentProfileDraft(
  name: string,
  takenIds: ReadonlySet<string>
): AgentProfileDraft {
  return {
    id: freshAgentProfileId(name, takenIds),
    name,
    enabledPlugins: null,
    mcpServerNames: null,
    pluginDirs: [],
    profileMcpServerNames: []
  }
}

/** Sources of the chosen names only; a source the scope does not use has nothing to copy. */
function chosenSources(
  names: readonly string[] | null,
  sources: Readonly<Record<string, McpServerSource>> | undefined
): Record<string, McpServerSource> | undefined {
  if (!sources) {
    return undefined
  }
  const picked = (names ?? []).filter((name) => Object.hasOwn(sources, name))
  return picked.length > 0
    ? Object.fromEntries(picked.map((name) => [name, sources[name]]))
    : undefined
}

/**
 * Trim, turn empty text into an absent field and drop duplicate list entries, unused sources and
 * copies again without a source.
 */
export function normalizeEditorFields(fields: AgentProfileEditorFields): AgentProfileEditorFields {
  const group = trimmedOrUndefined(fields.group)
  const description = trimmedOrUndefined(fields.description)
  const permissionsNote = trimmedOrUndefined(fields.permissionsNote)
  const mcpServerNames = fields.mcpServerNames ? unique(fields.mcpServerNames) : null
  const mcpServerSources = chosenSources(mcpServerNames, fields.mcpServerSources)
  const mcpServerRecopy = unique(fields.mcpServerRecopy ?? []).filter(
    (name) => mcpServerSources !== undefined && Object.hasOwn(mcpServerSources, name)
  )
  return {
    name: fields.name.trim(),
    ...(group === undefined ? {} : { group }),
    ...(description === undefined ? {} : { description }),
    ...(permissionsNote === undefined ? {} : { permissionsNote }),
    enabledPlugins: fields.enabledPlugins ? unique(fields.enabledPlugins) : null,
    mcpServerNames,
    ...(mcpServerSources ? { mcpServerSources } : {}),
    ...(mcpServerRecopy.length > 0 ? { mcpServerRecopy } : {})
  }
}

export function normalizeAgentProfileDraft(draft: AgentProfileDraft): AgentProfileDraft {
  return {
    id: draft.id,
    ...normalizeEditorFields(draft),
    // Picks that are switched off stay in the draft, so they can come back before a save.
    ...(draft.mcpServerSources ? { mcpServerSources: draft.mcpServerSources } : {}),
    ...(draft.mcpServerRecopy ? { mcpServerRecopy: draft.mcpServerRecopy } : {}),
    pluginDirs: draft.pluginDirs,
    profileMcpServerNames: draft.profileMcpServerNames
  }
}

/**
 * The fields a save sends; the id, the read-only parts and sources for the base's own servers stay
 * out, except for a server to copy again.
 */
export function editorFieldsOf(draft: AgentProfileDraft): AgentProfileEditorFields {
  const own = new Set(draft.profileMcpServerNames)
  const recopy = (draft.mcpServerRecopy ?? []).filter((name) => own.has(name))
  const kept = new Set(recopy)
  const sources = draft.mcpServerSources
    ? Object.fromEntries(
        Object.entries(draft.mcpServerSources).filter(([name]) => !own.has(name) || kept.has(name))
      )
    : undefined
  return normalizeEditorFields({
    name: draft.name,
    group: draft.group,
    description: draft.description,
    permissionsNote: draft.permissionsNote,
    enabledPlugins: draft.enabledPlugins,
    mcpServerNames: draft.mcpServerNames,
    mcpServerSources: sources,
    mcpServerRecopy: recopy
  })
}

function comparable(draft: AgentProfileDraft): string {
  const fields = editorFieldsOf(draft)
  const sources = fields.mcpServerSources ?? {}
  return JSON.stringify([
    fields.name,
    fields.group ?? null,
    fields.description ?? null,
    fields.permissionsNote ?? null,
    fields.enabledPlugins ? [...fields.enabledPlugins].sort() : null,
    fields.mcpServerNames ? [...fields.mcpServerNames].sort() : null,
    Object.keys(sources)
      .sort()
      .map((name) => [name, sources[name]]),
    [...(fields.mcpServerRecopy ?? [])].sort()
  ])
}

/** Key order, list order and surrounding blanks do not count as a change. */
export function isAgentProfileDraftDirty(
  base: AgentProfileDraft,
  draft: AgentProfileDraft
): boolean {
  return comparable(base) !== comparable(draft)
}

/**
 * Switch one plugin. From Claude's default the first switch writes the list the default stands for
 * (enabled, not organization-synced), so the other plugins keep their weight.
 */
export function togglePluginInDraft(
  draft: AgentProfileDraft,
  inventory: PluginRef,
  id: string,
  on: boolean
): AgentProfileDraft {
  if (inventory.plugins.some((plugin) => plugin.id === id && plugin.scope === 'synced')) {
    return draft
  }
  const current =
    draft.enabledPlugins ??
    inventory.plugins
      .filter((plugin) => plugin.enabled && plugin.scope !== 'synced')
      .map((plugin) => plugin.id)
  const next = on ? unique([...current, id]) : current.filter((entry) => entry !== id)
  return { ...draft, enabledPlugins: next }
}

export function resetPluginsToClaudeDefault(draft: AgentProfileDraft): AgentProfileDraft {
  return { ...draft, enabledPlugins: null }
}

/** Strict MCP scope on or off; the server names survive a round trip through `stash`. */
export function setStrictMcpScope(
  draft: AgentProfileDraft,
  stash: readonly string[] | null,
  on: boolean
): { draft: AgentProfileDraft; stash: string[] | null } {
  if (on) {
    return {
      draft: { ...draft, mcpServerNames: draft.mcpServerNames ?? [...(stash ?? [])] },
      stash: null
    }
  }
  return {
    draft: { ...draft, mcpServerNames: null },
    stash: draft.mcpServerNames ? [...draft.mcpServerNames] : stash ? [...stash] : null
  }
}

/**
 * Switch one server of the strict scope, only while strict. The profile's own servers keep their
 * config; any other name needs a source (passed here for a workspace or plugin server, or recorded
 * before), from which main copies the config on save. A workspace or plugin pick switched off is
 * dropped again; a new server stays, so its form need not be typed twice.
 */
export function toggleMcpServerInDraft(
  draft: AgentProfileDraft,
  name: string,
  on: boolean,
  source?: McpServerSource
): AgentProfileDraft {
  if (draft.mcpServerNames === null) {
    return draft
  }
  const own = draft.profileMcpServerNames.includes(name)
  const known = draft.mcpServerSources?.[name]
  if (!own && !known && !(on && source)) {
    return draft
  }
  const names = on
    ? unique([...draft.mcpServerNames, name])
    : draft.mcpServerNames.filter((entry) => entry !== name)
  if (own) {
    return { ...draft, mcpServerNames: names }
  }
  const { [name]: _dropped, ...others } = draft.mcpServerSources ?? {}
  const keep = on ? (known ?? source) : known?.kind === 'new' ? known : undefined
  return {
    ...draft,
    mcpServerNames: names,
    mcpServerSources: keep ? { ...others, [name]: keep } : others
  }
}

/** Adds a server typed into the editor's form to the strict scope, switched on. */
export function addNewMcpServerToDraft(
  draft: AgentProfileDraft,
  name: string,
  config: NewMcpServerConfig
): AgentProfileDraft {
  if (draft.mcpServerNames === null || draft.profileMcpServerNames.includes(name)) {
    return draft
  }
  return {
    ...draft,
    mcpServerNames: unique([...draft.mcpServerNames, name]),
    mcpServerSources: { ...draft.mcpServerSources, [name]: { kind: 'new', config } }
  }
}

export type DraftBaseState = 'current' | 'changed' | 'gone'

/** Whether the profile a stored draft was started from is still what it was. */
export function draftBaseState(
  persisted: { baseId: string | null; baseDigest: string | null },
  entries: readonly { profile: { id: string }; digest: string }[]
): DraftBaseState {
  if (persisted.baseId === null) {
    return 'current'
  }
  const entry = entries.find((candidate) => candidate.profile.id === persisted.baseId)
  if (!entry) {
    return 'gone'
  }
  return entry.digest === persisted.baseDigest ? 'current' : 'changed'
}

/**
 * The shape `weighProfileContext` reads. It looks only at the keys of `mcpServers`, so empty
 * placeholders stand in for configs the panel never sees.
 */
export function weighableProfile(
  draft: AgentProfileDraft
): Pick<ClaudeAgentProfile, 'enabledPlugins' | 'pluginDirs' | 'mcpServers'> {
  return {
    ...(draft.enabledPlugins ? { enabledPlugins: draft.enabledPlugins } : {}),
    pluginDirs: draft.pluginDirs,
    ...(draft.mcpServerNames
      ? { mcpServers: Object.fromEntries(draft.mcpServerNames.map((name) => [name, {}])) }
      : {})
  }
}

type McpServerRefusal = 'unknown_mcp_server' | 'unapproved_mcp_server' | 'invalid_mcp_server'

/** A config main read for one source, or why it could not. */
export type ResolvedMcpServerConfig =
  | { ok: true; config: ClaudeProfileMcpServer }
  | { ok: false; reason: McpServerRefusal }

/**
 * The profile to store: everything outside the editor's fields comes from `base`, a server's
 * config comes from `base` by name or else from `resolved` (what main read for the sources), and
 * the account link never survives a save. A server `mcpServerRecopy` names takes its config from
 * `resolved` even when the base holds it, and the save fails like a new pick when it cannot be read.
 */
export function applyEditorFieldsToProfile(
  base: ClaudeAgentProfile | null,
  id: string,
  rawFields: AgentProfileEditorFields,
  resolved: Readonly<Record<string, ResolvedMcpServerConfig>> = {}
): { ok: true; profile: ClaudeAgentProfile } | { ok: false; reason: McpServerRefusal } {
  const fields = normalizeEditorFields(rawFields)
  let mcpServers: ClaudeAgentProfile['mcpServers']
  if (fields.mcpServerNames) {
    const configs = base?.mcpServers ?? {}
    const recopy = new Set(fields.mcpServerRecopy ?? [])
    const picked: [string, ClaudeProfileMcpServer][] = []
    for (const name of fields.mcpServerNames) {
      // The profile's own server wins a name clash with a source, unless it is to be copied again.
      const read: ResolvedMcpServerConfig =
        Object.hasOwn(configs, name) && !recopy.has(name)
          ? { ok: true, config: configs[name] }
          : (resolved[name] ?? { ok: false, reason: 'unknown_mcp_server' })
      if (!read.ok) {
        return { ok: false, reason: read.reason }
      }
      picked.push([name, structuredClone(read.config)])
    }
    mcpServers = Object.fromEntries(picked)
  }
  const {
    id: _id,
    name: _name,
    group: _group,
    description: _description,
    permissionsNote: _permissionsNote,
    enabledPlugins: _enabledPlugins,
    mcpServers: _mcpServers,
    accountId: _accountId,
    ...kept
  } = structuredClone(base ?? { id, name: fields.name })
  return {
    ok: true,
    profile: {
      ...kept,
      id,
      name: fields.name,
      ...(fields.group === undefined ? {} : { group: fields.group }),
      ...(fields.description === undefined ? {} : { description: fields.description }),
      ...(fields.permissionsNote === undefined ? {} : { permissionsNote: fields.permissionsNote }),
      ...(fields.enabledPlugins ? { enabledPlugins: fields.enabledPlugins } : {}),
      ...(mcpServers ? { mcpServers } : {})
    }
  }
}
