import type {
  AgentProfileCatalogWarning,
  AgentProfileOrigin,
  DefaultProfileState,
  ResetDefaultAgentProfileResult
} from '../agent-profile-catalog'
import type { ClaudeAgentProfile } from '../agent-profile-types'
import type { WeighableInventory } from '../profile-context-weight'
import type { McpServerSource } from './agent-profile-mcp-sources'
import type { ProfileRunUsageSlice } from './agent-profile-unused-tips'

/** Why a profile cannot be edited in place; the editor offers a copy instead. */
export type AgentProfileCopyOnlyReason = 'central' | 'default' | 'account'

export type AgentProfileEditability =
  | { kind: 'editable' }
  | { kind: 'copy-only'; reason: AgentProfileCopyOnlyReason }

/** A profile as the editor panel sees it: MCP configs (which can hold tokens) are reduced to their names. */
export type RedactedAgentProfile = Omit<ClaudeAgentProfile, 'mcpServers'> & {
  mcpServerNames?: string[]
}

export type AgentProfileEditorEntry = {
  profile: RedactedAgentProfile
  origin: AgentProfileOrigin
  editability: AgentProfileEditability
  /** `agentProfileDigest` of the full stored profile; the save refuses when it no longer matches. */
  digest: string
  defaultState?: DefaultProfileState
  shadowsLocal?: boolean
}

export type AgentProfileEditorCatalog = {
  entries: AgentProfileEditorEntry[]
  /** Every id a new profile must avoid: catalog entries (central too) and hidden local ones. */
  takenIds: string[]
  /** What went wrong reading the central folder (paths and file names, never contents). Absent from an older main. */
  warnings?: AgentProfileCatalogWarning[]
}

/** The only fields the editor changes; every other profile field is carried over from the base profile. */
export type AgentProfileEditorFields = {
  name: string
  group?: string
  description?: string
  permissionsNote?: string
  /** Null leaves plugins at Claude's default. */
  enabledPlugins: string[] | null
  /**
   * Null leaves MCP servers at Claude's default. Each name is a server of the base profile or has an
   * entry in `mcpServerSources`, whose config main copies in on save.
   */
  mcpServerNames: string[] | null
  /**
   * Where a server the base profile does not hold comes from. The profile's own server wins a name
   * clash, unless `mcpServerRecopy` names it.
   */
  mcpServerSources?: Record<string, McpServerSource>
  /**
   * The profile's own servers whose config main copies again from their entry in
   * `mcpServerSources` (a copy that no longer matches its source, #120).
   */
  mcpServerRecopy?: string[]
}

export type AgentProfileDraft = AgentProfileEditorFields & {
  id: string
  /** Read-only, only so the weight counts plugin folders. */
  pluginDirs: string[]
  /** Read-only: the base profile's own server names, which the switches can turn on or off. */
  profileMcpServerNames: string[]
}

/** Inventory and measurements as `claudePlugins.weights` returns them. */
export type ProfileWeightReading = {
  inventory: WeighableInventory
  measurements: Record<string, number>
  pending: string[]
  failed: string[]
}

export type AgentProfileSaveRequest = {
  mode: 'create' | 'update'
  id: string
  /** Profile whose non-editor fields a new profile starts from (a copy). */
  baseId?: string
  /** Digest the editor saw for the stored profile; required for an update. */
  baseDigest?: string
  fields: AgentProfileEditorFields
}

export type AgentProfileSaveRefusal =
  | 'invalid_profile'
  | 'account_profile'
  | 'default_read_only'
  | 'reserved_default_id'
  | 'central_id'
  | 'id_taken'
  | 'not_found'
  | 'conflict'
  | 'unknown_mcp_server'
  | 'unapproved_mcp_server'
  | 'invalid_mcp_server'
  | 'unavailable'

export type AgentProfileSaveResult =
  | { ok: true; profile: RedactedAgentProfile; digest: string }
  | { ok: false; reason: AgentProfileSaveRefusal }

/**
 * Per profile id, the servers whose stored config differs from what their source holds now, each
 * with that source (the one the editor offers under the same name). Names and sources only.
 */
export type StaleMcpCopies = Record<string, Record<string, McpServerSource>>

/**
 * Per profile id and out-of-date server, the top-level config keys whose value differs from the
 * source (`command`, `args`, `env`, `url`, ...; #151). Key names only, never a value.
 */
export type StaleMcpCopyKeys = Record<string, Record<string, string[]>>

/** `claudePlugins.profileEditorMcpCopies`; `changedKeys` is absent from an Orca before #151. */
export type AgentProfileMcpCopies = { stale: StaleMcpCopies; changedKeys?: StaleMcpCopyKeys }

/** What the editor worker hands the panel for the usage-based tip. */
export type ProfileLoadoutUsage =
  | { status: 'ready'; runs: ProfileRunUsageSlice[] }
  | { status: 'unavailable' }

/** The profile minus MCP configs; the one place a config is dropped before it leaves the main process. */
export function redactAgentProfile(profile: ClaudeAgentProfile): RedactedAgentProfile {
  const { mcpServers, ...rest } = structuredClone(profile)
  return mcpServers ? { ...rest, mcpServerNames: Object.keys(mcpServers) } : rest
}

/** `claudePlugins.profileEditorResetDefault`: main's reset answer, or no writable store on this host. */
export type AgentProfileResetDefaultResult =
  | ResetDefaultAgentProfileResult
  | { ok: false; reason: 'unavailable' }

export type AgentProfileResetDefaultRefusal = Extract<
  AgentProfileResetDefaultResult,
  { ok: false }
>['reason']
