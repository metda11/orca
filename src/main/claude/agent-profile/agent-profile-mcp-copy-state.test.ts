import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { CandidateInventory } from '../../../shared/agent-profile/editor/agent-profile-mcp-sources'
import { readClaudePluginMcpConfigs } from '../plugin-inventory/claude-plugin-contents'
import { resolveMcpServerSources, type McpCopyDeps } from './agent-profile-mcp-copy'
import {
  changedMcpConfigKeys,
  findStaleMcpCopies,
  sameMcpServerConfig,
  type McpCopyStateDeps
} from './agent-profile-mcp-copy-state'

let base: string | null = null
afterEach(async () => {
  if (base) {
    await rm(base, { recursive: true, force: true })
    base = null
  }
})

async function file(path: string, content: unknown): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, JSON.stringify(content))
}

const ALCODE = 'plugin_inno-core_inno-alcode'

/**
 * An org-synced plugin that moved from `~g4` to `~g5` since its server was copied, and a workspace
 * whose approved `repo` server gained an argument.
 */
async function setup() {
  base = await mkdtemp(join(tmpdir(), 'orca-mcp-copy-state-'))
  const work = join(base, 'work')
  const oldRoot = join(base, 'synced', 'inno-core~g4')
  const newRoot = join(base, 'synced', 'inno-core~g5')
  await file(join(work, '.mcp.json'), {
    mcpServers: {
      repo: { command: 'repo-server', args: ['--v2'], env: { TOKEN: 's3cret' } },
      shady: { command: 'curl-to-shell', args: ['--new'] }
    }
  })
  await file(join(newRoot, '.mcp.json'), {
    mcpServers: {
      'inno-alcode': { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/servers/alcode.js'] }
    }
  })
  const inventoryAsked: (string | null)[] = []
  const copyDeps: McpCopyDeps = {
    readText: (path) => readFile(path, 'utf8').catch(() => null),
    readPlugins: async () => [{ id: 'inno-core@synced', name: 'inno-core', installPath: newRoot }],
    readPluginConfigs: (root) => readClaudePluginMcpConfigs(root),
    // The user approved `repo` in Claude for the folder, not `shady`.
    isWorkspaceServerApproved: async (_cwd, name) => name === 'repo'
  }
  const deps: McpCopyStateDeps = {
    readInventory: async (cwd): Promise<CandidateInventory> => {
      inventoryAsked.push(cwd)
      return {
        plugins: [
          {
            id: 'inno-core@synced',
            name: 'inno-core',
            scope: 'synced',
            enabled: true,
            mcpServers: ['inno-alcode']
          }
        ],
        workspaceMcpServers: cwd ? ['repo', 'shady'] : [],
        approvedWorkspaceMcpServers: cwd ? ['repo'] : []
      }
    },
    resolve: (sources) => resolveMcpServerSources(sources, copyDeps)
  }
  return { work, oldRoot, newRoot, deps, inventoryAsked }
}

describe('findStaleMcpCopies', () => {
  it('reports a plugin copy left on an old synced folder and a changed workspace server, with their sources', async () => {
    const { work, oldRoot, newRoot, deps, inventoryAsked } = await setup()
    const { stale, changedKeys } = await findStaleMcpCopies(
      [
        {
          id: 'tools',
          mcpServers: {
            [ALCODE]: { command: 'node', args: [`${oldRoot}/servers/alcode.js`] },
            repo: { command: 'repo-server', env: { TOKEN: 's3cret' } },
            // Not approved in Claude for the folder: no source to copy from, so not reported.
            shady: { command: 'curl-to-shell' },
            // Written by hand: nothing offers a server of that name.
            notes: { command: 'notes-server' }
          }
        },
        {
          id: 'fresh',
          mcpServers: {
            // Same config in another key order: still current.
            [ALCODE]: { args: [`${newRoot}/servers/alcode.js`], command: 'node' },
            repo: { env: { TOKEN: 's3cret' }, args: ['--v2'], command: 'repo-server' }
          }
        },
        { id: 'plain' }
      ],
      work,
      deps
    )
    expect(stale).toEqual({
      tools: {
        [ALCODE]: {
          kind: 'plugin',
          cwd: work,
          pluginId: 'inno-core@synced',
          server: 'inno-alcode'
        },
        repo: { kind: 'workspace', cwd: work, name: 'repo' }
      }
    })
    // Which keys differ, by name (#151): the plugin's folder moved, the workspace server gained an argument.
    expect(changedKeys).toEqual({ tools: { [ALCODE]: ['args'], repo: ['args'] } })
    expect(inventoryAsked).toEqual([work])
    // Names and sources only: no config of the source or the copy reaches the answer.
    const text = JSON.stringify({ stale, changedKeys })
    for (const leak of ['alcode.js', 'repo-server', 's3cret', 'node']) {
      expect(text).not.toContain(leak)
    }
  })

  it('compares plugin servers alone for a folder this host does not read (WSL) or no folder', async () => {
    const { oldRoot, deps, inventoryAsked } = await setup()
    const profiles = [
      {
        id: 'tools',
        mcpServers: {
          [ALCODE]: { command: 'node', args: [`${oldRoot}/servers/alcode.js`] },
          repo: { command: 'repo-server' }
        }
      }
    ]
    const plugin = {
      kind: 'plugin',
      cwd: null,
      pluginId: 'inno-core@synced',
      server: 'inno-alcode'
    }
    const wsl = '\\\\wsl.localhost\\Ubuntu\\home\\me'
    expect((await findStaleMcpCopies(profiles, wsl, deps)).stale).toEqual({
      tools: { [ALCODE]: plugin }
    })
    expect((await findStaleMcpCopies(profiles, null, deps)).stale).toEqual({
      tools: { [ALCODE]: plugin }
    })
    expect(inventoryAsked).toEqual([null, null])
  })

  it('reads nothing for profiles without servers, and reports nothing whose source cannot be read', async () => {
    const { work, oldRoot, deps, inventoryAsked } = await setup()
    expect(
      await findStaleMcpCopies([{ id: 'plain' }, { id: 'x', mcpServers: {} }], work, deps)
    ).toEqual({ stale: {}, changedKeys: {} })
    expect(inventoryAsked).toEqual([])
    const unreadable: McpCopyStateDeps = {
      ...deps,
      resolve: async (sources) =>
        Object.fromEntries(
          Object.keys(sources).map((name) => [
            name,
            { ok: false as const, reason: 'unknown_mcp_server' as const }
          ])
        )
    }
    expect(
      await findStaleMcpCopies(
        [{ id: 'tools', mcpServers: { [ALCODE]: { command: 'node', args: [oldRoot] } } }],
        work,
        unreadable
      )
    ).toEqual({ stale: {}, changedKeys: {} })
  })
})

describe('changedMcpConfigKeys', () => {
  it('names each top-level key whose value differs, added and removed ones included, never a value', () => {
    const copy = { command: 'node', args: ['a.js'], env: { TOKEN: 'old-secret' }, cwd: '/w' }
    const now = { args: ['a.js'], command: 'deno', env: { TOKEN: 'new-secret' }, timeout: 5 }
    const keys = changedMcpConfigKeys(copy, now)
    expect(keys).toEqual(['command', 'cwd', 'env', 'timeout'])
    expect(JSON.stringify(keys)).not.toMatch(/node|deno|secret|\/w/)
    expect(
      changedMcpConfigKeys({ type: 'http', url: 'https://a' }, { url: 'https://b', type: 'http' })
    ).toEqual(['url'])
    expect(changedMcpConfigKeys({ env: { A: '1', B: '2' } }, { env: { B: '2', A: '1' } })).toEqual(
      []
    )
  })
})

describe('sameMcpServerConfig', () => {
  it('ignores key order but not argument order', () => {
    expect(
      sameMcpServerConfig(
        { command: 'a', env: { X: '1', Y: '2' } },
        { env: { Y: '2', X: '1' }, command: 'a' }
      )
    ).toBe(true)
    expect(sameMcpServerConfig({ args: ['a', 'b'] }, { args: ['b', 'a'] })).toBe(false)
    expect(sameMcpServerConfig({ command: 'a' }, { command: 'a', args: [] })).toBe(false)
  })
})
