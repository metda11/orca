import { describe, expect, it } from 'vitest'
import {
  mcpServerCandidates,
  mcpSourceFolders,
  parseMcpServerSource,
  pluginMcpServerKey,
  unapprovedWorkspaceMcpServers
} from './agent-profile-mcp-sources'

const inventory = {
  plugins: [
    {
      id: 'inno-core@synced',
      name: 'inno-core',
      scope: 'synced' as const,
      enabled: true,
      mcpServers: ['inno-alcode']
    },
    { id: 'off@m', name: 'off', scope: 'user' as const, enabled: false, mcpServers: ['db'] }
  ],
  workspaceMcpServers: ['repo', 'shady'],
  approvedWorkspaceMcpServers: ['repo']
}

describe('pluginMcpServerKey', () => {
  it('gives the copy the tool names Claude gives the plugin server', () => {
    // Claude: server `plugin:inno-core:inno-alcode`, tools `mcp__plugin_inno-core_inno-alcode__<tool>`.
    expect(pluginMcpServerKey('inno-core', 'inno-alcode')).toBe('plugin_inno-core_inno-alcode')
    expect(pluginMcpServerKey('a.b', 'c d')).toBe('plugin_a_b_c_d')
  })
})

describe('mcpServerCandidates', () => {
  it('offers the workspace servers with their folder and every plugin server, also of a plugin that is off', () => {
    expect(mcpServerCandidates(inventory, '/work/repo')).toEqual([
      { name: 'repo', source: { kind: 'workspace', cwd: '/work/repo', name: 'repo' } },
      {
        name: 'plugin_inno-core_inno-alcode',
        source: {
          kind: 'plugin',
          cwd: '/work/repo',
          pluginId: 'inno-core@synced',
          server: 'inno-alcode'
        }
      },
      {
        name: 'plugin_off_db',
        source: { kind: 'plugin', cwd: '/work/repo', pluginId: 'off@m', server: 'db' }
      }
    ])
  })

  it('offers no workspace server the user has not approved in Claude for the folder', () => {
    const names = (approved?: string[]) =>
      mcpServerCandidates({ ...inventory, approvedWorkspaceMcpServers: approved }, '/work/repo')
        .filter((candidate) => candidate.source.kind === 'workspace')
        .map((candidate) => candidate.name)
    expect(names(['repo'])).toEqual(['repo'])
    expect(names(['repo', 'shady'])).toEqual(['repo', 'shady'])
    // An inventory that names no approval offers none.
    expect(names(undefined)).toEqual([])
    expect(unapprovedWorkspaceMcpServers(inventory)).toEqual(['shady'])
  })

  it('offers no workspace server without a folder on this machine', () => {
    expect(mcpServerCandidates(inventory, null).map((candidate) => candidate.name)).toEqual([
      'plugin_inno-core_inno-alcode',
      'plugin_off_db'
    ])
  })
})

describe('parseMcpServerSource', () => {
  it('takes the three kinds and nothing else', () => {
    const workspace = { kind: 'workspace', cwd: '/w', name: 'repo' }
    expect(parseMcpServerSource(workspace)).toEqual(workspace)
    const plugin = { kind: 'plugin', cwd: null, pluginId: 'a@m', server: 's' }
    expect(parseMcpServerSource(plugin)).toEqual(plugin)
    const fresh = { kind: 'new', config: { type: 'stdio', command: 'x', args: [], env: {} } }
    expect(parseMcpServerSource(fresh)).toEqual(fresh)
    expect(parseMcpServerSource({ ...workspace, extra: 1 })).toBeNull()
    expect(parseMcpServerSource({ ...plugin, cwd: 5 })).toBeNull()
    expect(
      parseMcpServerSource({ kind: 'new', config: { ...fresh.config, env: { T: 'plain' } } })
    ).toBeNull()
    expect(parseMcpServerSource({ kind: 'file', path: '/x' })).toBeNull()
  })
})

describe('mcpSourceFolders', () => {
  it('lists each folder a workspace or plugin source reads from once', () => {
    expect(
      mcpSourceFolders({
        a: { kind: 'workspace', cwd: '/w', name: 'a' },
        b: { kind: 'plugin', cwd: '/w', pluginId: 'p@m', server: 'b' },
        c: { kind: 'plugin', cwd: null, pluginId: 'p@m', server: 'c' },
        d: { kind: 'new', config: { type: 'sse', url: 'https://x', headers: {} } }
      })
    ).toEqual(['/w'])
  })
})
