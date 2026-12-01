import type {
  AgentProfileCatalog,
  AgentProfileCatalogEntry
} from '../../../shared/agent-profile/agent-profile-catalog'
import { DEFAULT_AGENT_PROFILES } from '../../../shared/agent-profile/default-agent-profiles'
import type { AgentProfilePreflightFinding } from '../../../shared/agent-profile/agent-profile-preflight'
import type { ClaudePluginInventoryEntry } from '../../../shared/claude-plugins/claude-plugin-inventory'
import { primeAgentProfileRoot } from '@/lib/agent-session/launch/profile/agent-profile-root'

export function fixturePlugin(
  id: string,
  extra: Partial<ClaudePluginInventoryEntry> = {}
): ClaudePluginInventoryEntry {
  return {
    id,
    name: id.split('@')[0] ?? id,
    marketplace: id.split('@')[1] ?? 'm',
    scope: 'user',
    enabled: true,
    installPath: `/p/${id}`,
    dependencies: [],
    skills: [],
    agents: [],
    commands: [],
    mcpServers: [],
    ...extra
  }
}

// A call argument, not a literal `description:` property: fixture copy is not UI copy to localize.
const described = (description: string) => ({ description })

export const FIXTURE_PLUGINS: ClaudePluginInventoryEntry[] = [
  fixturePlugin('superpowers@market', {
    ...described('Planning and review workflows'),
    skills: ['brainstorming', 'writing-plans', 'debugging'],
    agents: ['reviewer']
  }),
  fixturePlugin('docs@market', { skills: ['lookup'], mcpServers: ['docs'] }),
  fixturePlugin('org-tools@synced', { scope: 'synced', commands: ['sync'] })
]

export const FIXTURE_CATALOG: AgentProfileCatalog = {
  warnings: [],
  entries: [
    ...DEFAULT_AGENT_PROFILES.map((profile): AgentProfileCatalogEntry => ({
      origin: 'default',
      readOnly: false,
      defaultState: 'current',
      profile
    })),
    {
      origin: 'central',
      readOnly: true,
      profile: {
        id: 'team-lean',
        name: 'Lean docs',
        group: 'Team',
        ...described('Only the docs plugin and one MCP server, for fast lookups.'),
        enabledPlugins: ['docs@market', 'missing@market'],
        mcpServers: { docs: { type: 'http', url: 'https://example.test/mcp' } },
        model: 'sonnet'
      }
    },
    {
      origin: 'local',
      readOnly: false,
      profile: { id: 'scratch', name: 'Scratch', enabledPlugins: ['superpowers@market'] }
    },
    {
      origin: 'local',
      readOnly: false,
      profile: { id: 'managed', name: 'Managed account', accountId: 'acct-1' }
    }
  ]
}

export type FixtureProfileApis = {
  catalog?: AgentProfileCatalog | 'fail'
  /** Findings by profile id; `'fail'` makes the check unreachable, `'hang'` never answers. */
  preflight?: Record<string, AgentProfilePreflightFinding[]> | 'fail' | 'hang'
  weights?: 'measured' | 'measuring' | 'fail'
}

/** The three reads the start picker makes, answered without a runtime or a main process. */
export function stubAgentProfileApis(apis: FixtureProfileApis = {}): void {
  const app: unknown = window.api.app
  Reflect.set(window.api, 'app', {
    ...(typeof app === 'object' ? app : {}),
    getAgentProfileRoot: async () => '/userdata',
    offerProfileEditorTarget: async () => true,
    getAgentProfileCatalog: () =>
      apis.catalog === 'fail'
        ? Promise.reject(new Error('catalog'))
        : Promise.resolve(apis.catalog ?? FIXTURE_CATALOG),
    preflightAgentProfile: (request: { profileId: string }) => {
      if (apis.preflight === 'hang') {
        return new Promise<never>(() => {})
      }
      if (apis.preflight === 'fail') {
        return Promise.reject(new Error('ipc'))
      }
      return Promise.resolve(apis.preflight?.[request.profileId] ?? [])
    }
  })
  const runtime: unknown = window.api.runtime
  Reflect.set(window.api, 'runtime', {
    ...(typeof runtime === 'object' ? runtime : {}),
    call: async ({ method }: { method: string }) => {
      if (method !== 'claudePlugins.weights' || apis.weights === 'fail') {
        return { ok: false, error: { code: 'runtime_error', message: method } }
      }
      const measured = apis.weights !== 'measuring'
      return {
        ok: true,
        result: {
          inventory: {
            configDir: '/home/me/.claude',
            cwd: null,
            plugins: FIXTURE_PLUGINS,
            workspaceMcpServers: ['repo-index'],
            readAt: 1
          },
          measurements: measured
            ? { 'superpowers@market': 1800, 'docs@market': 400, 'org-tools@synced': 150 }
            : { 'org-tools@synced': 150 },
          pending: measured ? [] : ['superpowers@market', 'docs@market'],
          failed: []
        }
      }
    }
  })
  void primeAgentProfileRoot()
}
