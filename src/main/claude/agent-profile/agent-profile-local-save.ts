import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import { DEFAULT_AGENT_PROFILES } from '../../../shared/agent-profile/default-agent-profiles'
import {
  applyEditorFieldsToProfile,
  normalizeEditorFields
} from '../../../shared/agent-profile/editor/agent-profile-draft'
import type {
  AgentProfileEditorFields,
  AgentProfileSaveRefusal,
  AgentProfileSaveRequest
} from '../../../shared/agent-profile/editor/agent-profile-editor-types'
import {
  parseMcpServerSource,
  type McpServerSource
} from '../../../shared/agent-profile/editor/agent-profile-mcp-sources'
import { agentProfileDigest, type AgentProfileSettingsStore } from './agent-profile-catalog-service'
import { resolveMcpServerSources } from './agent-profile-mcp-copy'
import {
  parseCentralAgentProfile,
  readCentralAgentProfileFolder,
  type CentralAgentProfileRead
} from './central-agent-profile-folder'

export type LocalSaveDeps = {
  readCentral?: (dir: string) => Promise<Pick<CentralAgentProfileRead, 'profiles'>>
  templates?: readonly ClaudeAgentProfile[]
  resolveMcpSources?: typeof resolveMcpServerSources
}

export type LocalSaveResult =
  | { ok: true; profile: ClaudeAgentProfile; digest: string }
  | { ok: false; reason: AgentProfileSaveRefusal }

const refuse = (reason: AgentProfileSaveRefusal): LocalSaveResult => ({ ok: false, reason })

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

/** Shape check of what the editor sends, before anything is read; the strict profile parser does the rest. */
function checkFields(
  id: string,
  fields: AgentProfileEditorFields
): 'account_profile' | 'invalid_profile' | 'invalid_mcp_server' | null {
  if (typeof fields !== 'object' || fields === null) {
    return 'invalid_profile'
  }
  if (Object.hasOwn(fields, 'accountId')) {
    return 'account_profile'
  }
  const { mcpServerNames, enabledPlugins, mcpServerSources, mcpServerRecopy, ...visible } = fields
  const candidate = { id, ...visible, ...(enabledPlugins === null ? {} : { enabledPlugins }) }
  if (
    parseCentralAgentProfile(candidate) === null ||
    (mcpServerNames !== null && !isStringList(mcpServerNames)) ||
    (mcpServerRecopy !== undefined && !isStringList(mcpServerRecopy))
  ) {
    return 'invalid_profile'
  }
  if (mcpServerSources === undefined) {
    return null
  }
  if (typeof mcpServerSources !== 'object' || mcpServerSources === null) {
    return 'invalid_profile'
  }
  // Main checks a new server's config itself: a token typed as text never gets stored.
  return Object.values(mcpServerSources).every((source) => parseMcpServerSource(source) !== null)
    ? null
    : 'invalid_mcp_server'
}

function sourcesOf(fields: AgentProfileEditorFields): Record<string, McpServerSource> {
  const sources: Record<string, McpServerSource> = {}
  for (const [name, raw] of Object.entries(normalizeEditorFields(fields).mcpServerSources ?? {})) {
    const source = parseMcpServerSource(raw)
    if (source) {
      sources[name] = source
    }
  }
  return sources
}

/**
 * Create or update one local profile. The central folder is read first; everything after that
 * runs without a further await, so no other settings write can land between the read of
 * `agentProfiles` and its replacement. Only that one entry changes: other profiles, including
 * account-linked ones, are written back as they were.
 */
export async function saveLocalAgentProfile(
  store: AgentProfileSettingsStore,
  request: AgentProfileSaveRequest,
  deps: LocalSaveDeps = {}
): Promise<LocalSaveResult> {
  const { id, mode, baseId, baseDigest, fields } = request
  const invalid = typeof id === 'string' ? checkFields(id, fields) : 'invalid_profile'
  if (invalid) {
    return refuse(invalid)
  }
  const readCentral = deps.readCentral ?? readCentralAgentProfileFolder
  const centralDir = store.getSettings().agentProfileCentralDir?.trim()
  // Read before the settings: a source the base profile already covers is read for nothing, but no
  // await may come between reading `agentProfiles` and writing it back.
  const [central, resolved] = await Promise.all([
    centralDir ? readCentral(centralDir) : { profiles: [] },
    (deps.resolveMcpSources ?? resolveMcpServerSources)(sourcesOf(fields))
  ])

  // No await below: settings are read and replaced in the same tick.
  const settings = store.getSettings()
  const local = settings.agentProfiles ?? []
  const templates = deps.templates ?? DEFAULT_AGENT_PROFILES
  const isDefaultCopy =
    templates.some((template) => template.id === id) &&
    settings.agentProfileDefaultBaselines?.[id] !== undefined

  if (central.profiles.some((profile) => profile.id === id)) {
    return refuse('central_id')
  }
  const index = local.findIndex((profile) => profile.id === id)
  let base: ClaudeAgentProfile | null
  if (mode === 'create') {
    if (isDefaultCopy) {
      return refuse('reserved_default_id')
    }
    if (index !== -1) {
      return refuse('id_taken')
    }
    base = null
    if (baseId !== undefined) {
      base =
        central.profiles.find((profile) => profile.id === baseId) ??
        local.find((profile) => profile.id === baseId) ??
        null
      if (!base) {
        return refuse('not_found')
      }
    }
  } else {
    if (index === -1) {
      return refuse('not_found')
    }
    base = local[index]
    if (base.accountId !== undefined) {
      return refuse('account_profile')
    }
    if (isDefaultCopy) {
      return refuse('default_read_only')
    }
    if (baseDigest === undefined || agentProfileDigest(base) !== baseDigest) {
      return refuse('conflict')
    }
  }

  const applied = applyEditorFieldsToProfile(base, id, fields, resolved)
  if (!applied.ok) {
    return refuse(applied.reason)
  }
  // The stored shape goes through the same strict parser a central file does.
  const profile = parseCentralAgentProfile(applied.profile)
  if (!profile) {
    return refuse('invalid_profile')
  }
  store.updateSettings({
    agentProfiles:
      mode === 'create'
        ? [...local, profile]
        : local.map((entry, i) => (i === index ? profile : entry))
  })
  return { ok: true, profile, digest: agentProfileDigest(profile) }
}
