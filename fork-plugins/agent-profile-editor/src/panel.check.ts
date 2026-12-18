// Scenarios for `orca plugin check` and `orca plugin shot`: the states the panel has to draw.
// Both mount the real worker beside them, so every request the panel can send is stubbed and
// nothing reaches a running Orca (#141).
import { defineCheck } from 'orca/testing'
import type {
  AgentProfileEditorEntry,
  ProfileLoadoutUsage,
  ProfileWeightReading
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import type { ProfileRunUsageSlice } from '../../../src/shared/agent-profile/editor/agent-profile-unused-tips'
import { orgNamedDraft, staleDraft, strictDraft } from './panel-check-drafts.ts'
import type {
  McpCopiesAnswer,
  ResetDefaultAnswer,
  SaveAnswer,
  SnapshotAnswer,
  WeightsAnswer
} from './protocol'

const plugin = (id: string, mcpServers: string[] = [], scope: 'user' | 'synced' = 'user') => ({
  id,
  name: id.split('@')[0],
  scope,
  enabled: true,
  mcpServers
})

const FULL: ProfileWeightReading = {
  inventory: {
    plugins: [
      plugin('lean@m'),
      plugin('fat@m', ['db']),
      plugin('docs@m'),
      plugin('org@synced', ['wiki'], 'synced')
    ],
    // `scratch` is not approved in Claude for the folder: listed, but offered for no copy.
    workspaceMcpServers: ['repo', 'scratch'],
    approvedWorkspaceMcpServers: ['repo']
  },
  measurements: { 'lean@m': 800, 'fat@m': 5200, 'docs@m': 1500, 'org@synced': 900 },
  pending: [],
  failed: []
}

const entry = (
  id: string,
  extra: Partial<Omit<AgentProfileEditorEntry, 'profile'>> & {
    profile?: Partial<AgentProfileEditorEntry['profile']>
    plugins?: string[]
  } = {}
): AgentProfileEditorEntry => {
  const { profile, plugins = ['lean@m', 'docs@m'], ...rest } = extra
  return {
    origin: 'local',
    editability: { kind: 'editable' },
    digest: `digest-${id}`,
    ...rest,
    // Answers must be plain JSON, so an absent plugin list is left out, not undefined.
    profile: {
      id,
      name: id,
      ...(plugins.length > 0 ? { enabledPlugins: plugins } : {}),
      ...profile
    }
  }
}

const ENTRIES: Record<string, AgentProfileEditorEntry> = {
  // Names the org plugin: a list switches org-synced plugins like any other (#177).
  'lean-dev': entry('lean-dev', {
    plugins: ['lean@m', 'docs@m', 'org@synced'],
    profile: { id: 'lean-dev', name: 'Lean dev', group: 'Dev' }
  }),
  plain: entry('plain', { profile: { id: 'plain', name: 'Plain', group: 'Dev' } }),
  review: entry('review', {
    origin: 'default',
    editability: { kind: 'copy-only', reason: 'default' },
    plugins: [],
    profile: { id: 'review', name: 'Review (no edits)' }
  }),
  'review-old': entry('review-old', {
    origin: 'default',
    editability: { kind: 'copy-only', reason: 'default' },
    defaultState: 'outdated',
    plugins: [],
    profile: { id: 'review-old', name: 'Review (older template)' }
  }),
  'review-mine': entry('review-mine', {
    origin: 'default',
    editability: { kind: 'copy-only', reason: 'default' },
    defaultState: 'edited',
    plugins: [],
    profile: { id: 'review-mine', name: 'Review (changed)' }
  }),
  team: entry('team', {
    origin: 'central',
    editability: { kind: 'copy-only', reason: 'central' },
    profile: { id: 'team', name: 'Team standard', mcpServerNames: ['team-db'] }
  }),
  linked: entry('linked', {
    editability: { kind: 'copy-only', reason: 'account' },
    profile: { id: 'linked', name: 'Linked', accountId: 'acc-1' }
  }),
  tools: entry('tools', {
    profile: {
      id: 'tools',
      name: 'Tools',
      mcpServerNames: ['plugin_fat_db', 'repo', 'notes']
    }
  })
}

const LOCAL_TARGET = { params: { cwd: '/work/repo' } }

// The copies of fat's `db` and of the workspace's `repo` no longer match their sources (#120): the
// plugin moved to another folder, the .mcp.json starts `repo` with other arguments (#151).
const STALE_COPIES: McpCopiesAnswer = {
  status: 'ready',
  stale: {
    tools: {
      plugin_fat_db: { kind: 'plugin', cwd: '/work/repo', pluginId: 'fat@m', server: 'db' },
      repo: { kind: 'workspace', cwd: '/work/repo', name: 'repo' }
    }
  },
  changedKeys: { tools: { plugin_fat_db: ['args', 'command'], repo: ['args'] } }
}
const SSH_TARGET = { params: {}, scope: 'account-only', reason: 'ssh' } as const

function snapshot(
  first: keyof typeof ENTRIES,
  reading: ProfileWeightReading = FULL,
  weights: WeightsAnswer = { status: 'ready', reading, target: LOCAL_TARGET },
  mcpCopies: McpCopiesAnswer = { status: 'ready', stale: {} }
) {
  const entries = [
    ENTRIES[first],
    ...Object.values(ENTRIES).filter((item) => item !== ENTRIES[first])
  ]
  return {
    ok: true as const,
    snapshot: {
      catalog: { entries, takenIds: entries.map((item) => item.profile.id) },
      weights,
      workspaceName: 'repo',
      mcpCopies
    }
  }
}

const run = (plugins: string[], used: string[] = []): ProfileRunUsageSlice => ({
  profileId: 'lean-dev',
  ist: { plugins },
  usage: { skills: used.map((name) => ({ name: `${name}:go` })), subagents: [], mcpServers: [] }
})

const usage = (runs: ProfileRunUsageSlice[]): ProfileLoadoutUsage => ({ status: 'ready', runs })

const NOTHING_SAVED = { kind: 'failed', detail: 'A check scenario saves nothing.' } as const

// The panel asks for these on its own (takeTarget on mount) or on a press; unstubbed they would
// use up a target Orca holds for the real editor, or write a profile.
const NO_RUNTIME = {
  'editor.takeTarget': () => ({ profileId: null }),
  'editor.save': (): SaveAnswer => ({ ok: false, error: NOTHING_SAVED }),
  'editor.resetDefault': (): ResetDefaultAnswer => ({ ok: false, error: NOTHING_SAVED })
}

const stubs = (
  first: keyof typeof ENTRIES,
  options: {
    reading?: ProfileWeightReading
    usage?: ProfileLoadoutUsage
    weights?: WeightsAnswer
    mcpCopies?: McpCopiesAnswer
  } = {}
) => ({
  requests: {
    ...NO_RUNTIME,
    'editor.snapshot': () => snapshot(first, options.reading, options.weights, options.mcpCopies),
    'editor.weights': () =>
      options.weights ?? {
        status: 'ready',
        reading: options.reading ?? FULL,
        target: LOCAL_TARGET
      },
    'editor.usage': () => options.usage ?? usage([])
  }
})

// An Orca without the fork's methods, or one that does not accept the worker's token.
const snapshotRefused = (detail: string) => ({
  requests: {
    ...NO_RUNTIME,
    'editor.snapshot': (): SnapshotAnswer => ({ ok: false, error: { kind: 'refused', detail } }),
    'editor.usage': (): ProfileLoadoutUsage => ({ status: 'unavailable' })
  }
})

const ORG_OFF: ProfileWeightReading = {
  ...FULL,
  inventory: {
    ...FULL.inventory,
    plugins: FULL.inventory.plugins.map((item) =>
      item.scope === 'synced' ? { ...item, enabled: false } : item
    )
  }
}

export default defineCheck({
  measured: stubs('lean-dev'),
  measuring: stubs('lean-dev', {
    reading: {
      ...FULL,
      measurements: { 'lean@m': 800 },
      pending: ['fat@m', 'docs@m', 'org@synced']
    }
  }),
  failed: stubs('lean-dev', {
    reading: { ...FULL, measurements: { 'lean@m': 800, 'fat@m': 5200 }, failed: ['docs@m'] }
  }),
  // Claude's own settings switch the org plugin off and the profile does not name it.
  'org-off': stubs('plain', { reading: ORG_OFF }),
  // The same, but the profile names it, so it loads in this profile only.
  'org-named': {
    ...stubs('lean-dev', { reading: ORG_OFF }),
    persisted: { plugin: { draft: orgNamedDraft() } }
  },
  'unavailable-ssh': stubs('lean-dev', {
    weights: { status: 'ready', reading: FULL, target: SSH_TARGET }
  }),
  'runtime-down': stubs('lean-dev', {
    weights: {
      status: 'unavailable',
      error: { kind: 'runtime_unavailable' },
      target: SSH_TARGET
    }
  }),
  central: stubs('team'),
  default: stubs('review'),
  'default-outdated': stubs('review-old'),
  'default-edited': stubs('review-mine'),
  account: stubs('linked'),
  conflict: { ...stubs('lean-dev'), persisted: { plugin: { draft: staleDraft() } } },
  'mcp-strict-picks': { ...stubs('lean-dev'), persisted: { plugin: { draft: strictDraft() } } },
  // Two of the profile's copies differ from their sources; "Copy again" takes them over on save.
  'mcp-stale-copy': stubs('tools', { mcpCopies: STALE_COPIES }),
  'no-runs': stubs('lean-dev', { usage: usage([]) }),
  'never-used-tip': stubs('lean-dev', {
    usage: usage([
      run(['lean', 'docs'], ['lean']),
      run(['lean', 'docs'], ['lean']),
      run(['lean', 'docs'], ['lean'])
    ])
  }),
  'method-missing': snapshotRefused('method_not_found'),
  'access-denied': snapshotRefused('unauthorized')
})
