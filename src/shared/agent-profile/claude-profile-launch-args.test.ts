import { describe, expect, it } from 'vitest'
import { buildClaudeProfileLaunch } from './claude-profile-launch-args'

const files = { settingsPath: '/tmp/p/settings.json', mcpConfigPath: '/tmp/p/mcp.json' }
const installed = (...ids: string[]) => ids.map((id) => ({ id, scope: 'user' }))

describe('buildClaudeProfileLaunch', () => {
  it('switches every other installed plugin off and scopes MCP strictly', () => {
    const launch = buildClaudeProfileLaunch(
      {
        id: 'p1',
        name: 'Review',
        enabledPlugins: ['a@m'],
        mcpServers: { docs: { type: 'http', url: 'https://example.test/mcp' } },
        model: 'sonnet',
        permissionMode: 'plan',
        allowedTools: ['Read', 'Grep'],
        appendSystemPrompt: 'Be brief.'
      },
      { installedPlugins: installed('a@m', 'b@m'), files }
    )
    expect(launch.argv).toEqual([
      '--settings',
      '/tmp/p/settings.json',
      '--mcp-config',
      '/tmp/p/mcp.json',
      '--strict-mcp-config',
      '--model',
      'sonnet',
      '--permission-mode',
      'plan',
      '--allowedTools',
      'Read,Grep',
      '--append-system-prompt',
      'Be brief.'
    ])
    expect(JSON.parse(launch.settings!.content)).toEqual({
      enabledPlugins: { 'a@m': true, 'b@m': false }
    })
    expect(JSON.parse(launch.mcpConfig!.content)).toEqual({
      mcpServers: { docs: { type: 'http', url: 'https://example.test/mcp' } }
    })
  })

  it('writes an org-synced plugin the profile leaves out off, like any other (#177)', () => {
    const launch = buildClaudeProfileLaunch(
      { id: 'p4', name: 'Lean', enabledPlugins: ['a@m'] },
      {
        installedPlugins: [
          { id: 'a@m', scope: 'user' },
          { id: 'playwright@official', scope: 'user' },
          { id: 'inno-core@synced', scope: 'synced' }
        ],
        files
      }
    )
    expect(JSON.parse(launch.settings!.content)).toEqual({
      enabledPlugins: { 'a@m': true, 'playwright@official': false, 'inno-core@synced': false }
    })
  })

  it('keeps an org-synced plugin the profile names on', () => {
    const launch = buildClaudeProfileLaunch(
      { id: 'p5', name: 'Org', enabledPlugins: ['inno-core@synced'] },
      { installedPlugins: [{ id: 'inno-core@synced', scope: 'synced' }], files }
    )
    expect(JSON.parse(launch.settings!.content)).toEqual({
      enabledPlugins: { 'inno-core@synced': true }
    })
  })

  it('ignores the display-only fields', () => {
    const base = {
      id: 'p3',
      name: 'Plan',
      enabledPlugins: ['a@m'],
      permissionMode: 'plan' as const
    }
    const options = { installedPlugins: installed('a@m', 'b@m'), files }
    expect(
      buildClaudeProfileLaunch(
        { ...base, group: 'Orca', description: 'Plans.', permissionsNote: 'Asks first.' },
        options
      )
    ).toEqual(buildClaudeProfileLaunch(base, options))
  })

  it("passes a stated default mode on, since the profile then replaces Orca's permission (#84)", () => {
    expect(
      buildClaudeProfileLaunch(
        { id: 'p6', name: 'Ask', permissionMode: 'default' },
        { installedPlugins: [], files }
      ).argv
    ).toEqual(['--permission-mode', 'default'])
  })

  it('emits nothing for an empty profile', () => {
    expect(
      buildClaudeProfileLaunch({ id: 'p2', name: 'Plain' }, { installedPlugins: [], files })
    ).toEqual({ argv: [], settings: null, mcpConfig: null })
  })
})
