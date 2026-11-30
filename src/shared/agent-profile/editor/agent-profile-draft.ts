import type { ClaudePluginInventory } from '../../claude-plugins/claude-plugin-inventory'
import type { ClaudeAgentProfile } from '../agent-profile-types'
import { freshAgentProfileId } from './agent-profile-copy'
import type {
  AgentProfileDraft,
  AgentProfileEditorFields,
  RedactedAgentProfile
} from './agent-profile-editor-types'

type PluginRef = Pick<ClaudePluginInventory, 'plugins'>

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

/** Trim, turn empty text into an absent field and drop duplicate list entries. */
export function normalizeEditorFields(fields: AgentProfileEditorFields): AgentProfileEditorFields {
  const group = trimmedOrUndefined(fields.group)
  const description = trimmedOrUndefined(fields.description)
  const permissionsNote = trimmedOrUndefined(fields.permissionsNote)
  return {
    name: fields.name.trim(),
    ...(group === undefined ? {} : { group }),
    ...(description === undefined ? {} : { description }),
    ...(permissionsNote === undefined ? {} : { permissionsNote }),
    enabledPlugins: fields.enabledPlugins ? unique(fields.enabledPlugins) : null,
    mcpServerNames: fields.mcpServerNames ? unique(fields.mcpServerNames) : null
  }
}

export function normalizeAgentProfileDraft(draft: AgentProfileDraft): AgentProfileDraft {
  return {
    id: draft.id,
    ...normalizeEditorFields(draft),
    pluginDirs: draft.pluginDirs,
    profileMcpServerNames: draft.profileMcpServerNames
  }
}

/** The fields a save sends; the id and the read-only parts of the draft stay out. */
export function editorFieldsOf(draft: AgentProfileDraft): AgentProfileEditorFields {
  return normalizeEditorFields({
    name: draft.name,
    group: draft.group,
    description: draft.description,
    permissionsNote: draft.permissionsNote,
    enabledPlugins: draft.enabledPlugins,
    mcpServerNames: draft.mcpServerNames
  })
}

function comparable(draft: AgentProfileDraft): string {
  const fields = editorFieldsOf(draft)
  return JSON.stringify([
    fields.name,
    fields.group ?? null,
    fields.description ?? null,
    fields.permissionsNote ?? null,
    fields.enabledPlugins ? [...fields.enabledPlugins].sort() : null,
    fields.mcpServerNames ? [...fields.mcpServerNames].sort() : null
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

/** Only the profile's own servers have a config to keep, so only they can be switched, and only while strict. */
export function toggleMcpServerInDraft(
  draft: AgentProfileDraft,
  name: string,
  on: boolean
): AgentProfileDraft {
  if (draft.mcpServerNames === null || !draft.profileMcpServerNames.includes(name)) {
    return draft
  }
  const names = on
    ? unique([...draft.mcpServerNames, name])
    : draft.mcpServerNames.filter((entry) => entry !== name)
  return { ...draft, mcpServerNames: names }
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

const EDITOR_OWNED_KEYS = [
  'id',
  'name',
  'group',
  'description',
  'permissionsNote',
  'enabledPlugins',
  'mcpServers',
  'accountId'
] as const

/**
 * The profile to store: everything outside the editor's fields comes from `base`, the server
 * configs are picked from it by name, and the account link never survives a save.
 */
export function applyEditorFieldsToProfile(
  base: ClaudeAgentProfile | null,
  id: string,
  rawFields: AgentProfileEditorFields
): { ok: true; profile: ClaudeAgentProfile } | { ok: false; reason: 'unknown_mcp_server' } {
  const fields = normalizeEditorFields(rawFields)
  let mcpServers: ClaudeAgentProfile['mcpServers']
  if (fields.mcpServerNames) {
    const configs = base?.mcpServers ?? {}
    if (fields.mcpServerNames.some((name) => !Object.hasOwn(configs, name))) {
      return { ok: false, reason: 'unknown_mcp_server' }
    }
    mcpServers = Object.fromEntries(
      fields.mcpServerNames.map((name) => [name, structuredClone(configs[name])])
    )
  }
  const kept = structuredClone(base ?? { id, name: fields.name }) as Record<string, unknown>
  for (const key of EDITOR_OWNED_KEYS) {
    delete kept[key]
  }
  return {
    ok: true,
    profile: {
      ...(kept as Omit<ClaudeAgentProfile, (typeof EDITOR_OWNED_KEYS)[number]>),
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
