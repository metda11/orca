// Unsaved editor drafts the check scenarios start from (`persisted.plugin.draft`).
import type { AgentProfileDraft } from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import type { StoredDraft } from './panel-state'

export const staleDraft = (): StoredDraft => {
  const draft = {
    id: 'lean-dev',
    name: 'Lean dev (edited)',
    enabledPlugins: ['lean@m', 'docs@m'],
    mcpServerNames: null,
    pluginDirs: [],
    profileMcpServerNames: []
  }
  return {
    draft,
    initial: { ...draft, name: 'Lean dev' },
    mode: 'update',
    baseId: 'lean-dev',
    baseDigest: 'digest-from-before',
    stash: null,
    idTouched: true,
    pluginListNoted: true
  }
}

// Strict scope with a workspace server, a plugin server and a new server picked, none saved yet.
export const strictDraft = (): StoredDraft => {
  const initial: AgentProfileDraft = {
    id: 'lean-dev',
    name: 'Lean dev',
    enabledPlugins: ['lean@m', 'docs@m'],
    mcpServerNames: null,
    pluginDirs: [],
    profileMcpServerNames: []
  }
  const draft: AgentProfileDraft = {
    ...initial,
    mcpServerNames: ['repo', 'plugin_fat_db', 'tracker'],
    mcpServerSources: {
      repo: { kind: 'workspace', cwd: '/work/repo', name: 'repo' },
      plugin_fat_db: { kind: 'plugin', cwd: '/work/repo', pluginId: 'fat@m', server: 'db' },
      tracker: {
        kind: 'new',
        config: {
          type: 'http',
          url: 'https://mcp.example.com/mcp',
          headers: { Authorization: 'Bearer ${TRACKER_TOKEN}' }
        }
      }
    }
  }
  return {
    draft,
    initial,
    mode: 'update',
    baseId: 'lean-dev',
    baseDigest: 'digest-lean-dev',
    stash: null,
    idTouched: true,
    pluginListNoted: true
  }
}

// A profile that names the org plugin (from its JSON or an older profile), not saved yet.
export const orgNamedDraft = (): StoredDraft => {
  const draft: AgentProfileDraft = {
    id: 'lean-dev',
    name: 'Lean dev',
    enabledPlugins: ['lean@m', 'docs@m', 'org@synced'],
    mcpServerNames: null,
    pluginDirs: [],
    profileMcpServerNames: []
  }
  return {
    draft,
    initial: { ...draft, enabledPlugins: ['lean@m', 'docs@m'] },
    mode: 'update',
    baseId: 'lean-dev',
    baseDigest: 'digest-lean-dev',
    stash: null,
    idTouched: true,
    pluginListNoted: true
  }
}
