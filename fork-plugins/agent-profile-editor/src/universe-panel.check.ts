// Scenarios for `orca plugin check` and `orca plugin shot --scenario`: the states the map has to
// draw. Every request is stubbed, so nothing reaches a real runtime.
import { defineCheck } from 'orca/testing'
import type { AgentProfileCatalogWarning } from '../../../src/shared/agent-profile/agent-profile-catalog'
import type {
  AgentProfileEditorEntry,
  ProfileWeightReading
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import type { ProfileWeightsTarget } from '../../../src/shared/agent-profile/editor/agent-profile-weights-target'
import {
  buildUniverseView,
  type UniverseWeightsInput
} from '../../../src/shared/agent-profile/universe/universe-view'
import type { UniverseReadAnswer } from '../../../src/shared/agent-profile/universe/universe-answers'

const plugin = (id: string, mcpServers: string[] = [], scope: 'user' | 'synced' = 'user') => ({
  id,
  name: id.split('@')[0],
  scope,
  enabled: true,
  mcpServers
})

const READING: ProfileWeightReading = {
  inventory: {
    plugins: [
      plugin('lean@m'),
      plugin('fat@m', ['db']),
      plugin('docs@m'),
      plugin('review@m'),
      plugin('org@synced', ['wiki'], 'synced')
    ],
    workspaceMcpServers: ['repo']
  },
  measurements: {
    'lean@m': 800,
    'fat@m': 5200,
    'docs@m': 1500,
    'review@m': 2400,
    'org@synced': 900
  },
  pending: [],
  failed: []
}

const entry = (
  id: string,
  name: string,
  group: string | undefined,
  plugins: string[],
  extra: Partial<Pick<AgentProfileEditorEntry, 'origin' | 'editability'>> & {
    mcp?: string[]
    accountId?: string
    permissionMode?: AgentProfileEditorEntry['profile']['permissionMode']
  } = {}
): AgentProfileEditorEntry => ({
  origin: extra.origin ?? 'local',
  editability: extra.editability ?? { kind: 'editable' },
  digest: `digest-${id}`,
  profile: {
    id,
    name,
    description: `${name} loads ${plugins.length} plugin${plugins.length === 1 ? '' : 's'}.`,
    ...(group ? { group } : {}),
    enabledPlugins: plugins,
    ...(extra.mcp ? { mcpServerNames: extra.mcp } : {}),
    ...(extra.accountId ? { accountId: extra.accountId } : {}),
    ...(extra.permissionMode ? { permissionMode: extra.permissionMode } : {})
  }
})

const ENTRIES = [
  entry('dev-lean', 'Dev lean', 'Development', ['lean@m', 'docs@m']),
  entry('dev-full', 'Dev full', 'Development', ['lean@m', 'fat@m', 'docs@m'], { mcp: ['db'] }),
  // An explicit `default` asks; the others take Orca's own permission (#146).
  entry('reviewer', 'Reviewer', 'Review', ['review@m', 'docs@m'], { permissionMode: 'default' }),
  entry('team', 'Team standard', 'Review', ['review@m'], {
    origin: 'central',
    editability: { kind: 'copy-only', reason: 'central' }
  }),
  entry('linked', 'Account linked', undefined, ['lean@m'], { accountId: 'acc-1' }),
  entry('plain', 'Plain', undefined, [])
]

const LOCAL: ProfileWeightsTarget = { params: { cwd: '/work/repo' } }

function read(
  options: {
    entries?: AgentProfileEditorEntry[]
    weights?: UniverseWeightsInput
    workspace?: { id: string; name: string; path: string; hostId: string | null } | null
    warnings?: AgentProfileCatalogWarning[]
  } = {}
): UniverseReadAnswer {
  const workspace =
    options.workspace === undefined
      ? { id: 'ws-1', name: 'repo', path: '/work/repo', hostId: 'local' }
      : options.workspace
  return {
    ok: true,
    view: buildUniverseView({
      catalog: {
        entries: options.entries ?? ENTRIES,
        takenIds: [],
        ...(options.warnings ? { warnings: options.warnings } : {})
      },
      weights: options.weights ?? { status: 'ready', reading: READING, target: LOCAL },
      workspace,
      fingerprint: workspace ? `fp-${workspace.id}` : null
    })
  }
}

const stubs = (answer: UniverseReadAnswer | (() => UniverseReadAnswer)) => ({
  requests: {
    'universe.read': typeof answer === 'function' ? answer : () => answer,
    'universe.start': () => ({ ok: true as const }),
    'universe.preflight': () => ({ status: 'checked' as const, findings: [] }),
    'universe.openEditor': () => ({ ok: true as const, opened: true })
  }
})

// Three profiles in one role, long names, a big MCP share and a thin plugin (issue #81): the case
// that overflowed a 320 and 480 px sidebar.
const THREE_PER_ROLE = [
  entry('plan', 'Plan only', 'Orca', ['org@synced', 'lean@m'], { mcp: ['db', 'wiki', 'repo'] }),
  entry('review', 'Review (no edits)', 'Orca', ['org@synced', 'lean@m'], {
    mcp: ['db', 'wiki', 'repo']
  }),
  entry('live', 'Live check plan', 'Orca', ['org@synced'], { mcp: ['db', 'wiki'] })
]

export default defineCheck({
  mixed: stubs(read()),
  'three-per-role': stubs(read({ entries: THREE_PER_ROLE })),
  measuring: stubs(
    read({
      weights: {
        status: 'ready',
        reading: {
          ...READING,
          measurements: { 'lean@m': 800 },
          pending: ['fat@m', 'docs@m', 'review@m', 'org@synced']
        },
        target: LOCAL
      }
    })
  ),
  'account-only-ssh': stubs(
    read({
      workspace: { id: 'ws-2', name: 'remote', path: '/srv/repo', hostId: 'ssh:box' },
      weights: {
        status: 'ready',
        reading: READING,
        target: { params: {}, scope: 'account-only', reason: 'ssh' }
      }
    })
  ),
  'no-workspace': stubs(
    read({
      workspace: null,
      weights: {
        status: 'ready',
        reading: READING,
        target: { params: {}, scope: 'account-only', reason: 'no-workspace' }
      }
    })
  ),
  'weights-unavailable': stubs(
    read({
      weights: { status: 'unavailable', error: { kind: 'timeout' }, target: LOCAL }
    })
  ),
  empty: stubs(read({ entries: [] })),
  'central-warnings': stubs(
    read({
      warnings: [
        { code: 'central_folder_writable_by_others', path: '/srv/team-profiles' },
        { code: 'central_profile_invalid', file: 'broken.json' },
        { code: 'central_profile_duplicate_id', file: 'team-copy.json', id: 'team' }
      ]
    })
  ),
  'central-unreadable': stubs(
    read({
      entries: [],
      warnings: [{ code: 'central_folder_unreadable', path: '//share/team-profiles' }]
    })
  ),
  'runtime-down': stubs({ ok: false, error: { kind: 'runtime_unavailable' } }),
  'method-missing': stubs({ ok: false, error: { kind: 'refused', detail: 'method_not_found' } })
})
