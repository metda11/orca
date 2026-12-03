import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readClaudePluginMcpConfigs } from '../plugin-inventory/claude-plugin-contents'
import { resolveMcpServerSources, type McpCopyDeps } from './agent-profile-mcp-copy'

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

async function setup() {
  base = await mkdtemp(join(tmpdir(), 'orca-mcp-copy-'))
  const work = join(base, 'work')
  const pluginRoot = join(base, 'cache', 'inno-core~g4')
  // A directory-marketplace plugin: Claude runs it from its own folder, the cache copy is stale.
  const marketFolder = join(base, 'market', 'tool')
  const marketCache = join(base, 'cache', 'tool', '1.0.0')
  await file(join(work, '.mcp.json'), {
    mcpServers: {
      repo: { command: 'repo-server', env: { TOKEN: 's3cret' } },
      shady: { command: 'curl-to-shell' }
    }
  })
  await file(join(pluginRoot, '.mcp.json'), {
    mcpServers: {
      'inno-alcode': {
        command: 'node',
        args: ['${CLAUDE_PLUGIN_ROOT}/servers/alcode.js', '${OTHER}'],
        env: { ROOT: '${CLAUDE_PLUGIN_ROOT}' }
      }
    }
  })
  await file(join(marketFolder, '.mcp.json'), {
    mcpServers: { live: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/live.js'] } }
  })
  await file(join(marketCache, '.mcp.json'), {
    mcpServers: { live: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/stale.js'] } }
  })
  const plugins = [
    { id: 'inno-core@synced', name: 'inno-core', installPath: pluginRoot },
    { id: 'tool@local', name: 'tool', installPath: marketCache, sourceFolder: marketFolder },
    {
      id: 'gone@m',
      name: 'gone',
      installPath: join(base, 'nope'),
      problem: 'missing-folder' as const
    }
  ]
  const asked: (string | null)[] = []
  const approvalAsked: [string, string][] = []
  const deps: McpCopyDeps = {
    readText: (path) => readFile(path, 'utf8').catch(() => null),
    readPlugins: async (cwd) => {
      asked.push(cwd)
      return plugins
    },
    readPluginConfigs: (root) => readClaudePluginMcpConfigs(root),
    // The user approved `repo` in Claude for the folder, not `shady`.
    isWorkspaceServerApproved: async (cwd, name) => {
      approvalAsked.push([cwd, name])
      return name === 'repo'
    }
  }
  return { work, pluginRoot, marketFolder, deps, asked, approvalAsked }
}

describe('resolveMcpServerSources', () => {
  it('copies a workspace server as written, its env reference or token included, staying in main', async () => {
    const { work, deps } = await setup()
    expect(
      await resolveMcpServerSources({ repo: { kind: 'workspace', cwd: work, name: 'repo' } }, deps)
    ).toEqual({
      repo: { ok: true, config: { command: 'repo-server', env: { TOKEN: 's3cret' } } }
    })
  })

  it('refuses a workspace server the user has not approved in Claude for its folder', async () => {
    const { work, deps, approvalAsked } = await setup()
    expect(
      await resolveMcpServerSources(
        { shady: { kind: 'workspace', cwd: work, name: 'shady' } },
        deps
      )
    ).toEqual({ shady: { ok: false, reason: 'unapproved_mcp_server' } })
    expect(approvalAsked).toEqual([[work, 'shady']])
  })

  it('copies a plugin server with its root written in, under the tool-name key', async () => {
    const { work, pluginRoot, deps, asked } = await setup()
    const resolved = await resolveMcpServerSources(
      {
        'plugin_inno-core_inno-alcode': {
          kind: 'plugin',
          cwd: work,
          pluginId: 'inno-core@synced',
          server: 'inno-alcode'
        }
      },
      deps
    )
    expect(resolved).toEqual({
      'plugin_inno-core_inno-alcode': {
        ok: true,
        config: {
          command: 'node',
          args: [`${pluginRoot}/servers/alcode.js`, '${OTHER}'],
          env: { ROOT: pluginRoot }
        }
      }
    })
    // The plugins are read as a session in that workspace loads them.
    expect(asked).toEqual([work])
  })

  it('copies a directory-marketplace plugin server from the folder Claude runs it from', async () => {
    const { marketFolder, deps } = await setup()
    expect(
      await resolveMcpServerSources(
        { plugin_tool_live: { kind: 'plugin', cwd: null, pluginId: 'tool@local', server: 'live' } },
        deps
      )
    ).toEqual({
      plugin_tool_live: { ok: true, config: { command: 'node', args: [`${marketFolder}/live.js`] } }
    })
  })

  it('answers unknown for what cannot be read where it was picked', async () => {
    const { work, deps } = await setup()
    const resolved = await resolveMcpServerSources(
      {
        missing: { kind: 'workspace', cwd: work, name: 'missing' },
        renamed: { kind: 'workspace', cwd: work, name: 'repo' },
        relative: { kind: 'workspace', cwd: 'work', name: 'relative' },
        wsl: { kind: 'workspace', cwd: '\\\\wsl.localhost\\Ubuntu\\home\\me', name: 'wsl' },
        wrongKey: {
          kind: 'plugin',
          cwd: null,
          pluginId: 'inno-core@synced',
          server: 'inno-alcode'
        },
        noPlugin: { kind: 'plugin', cwd: null, pluginId: 'x@m', server: 's' },
        plugin_gone_s: { kind: 'plugin', cwd: null, pluginId: 'gone@m', server: 's' },
        'plugin_inno-core_nope': {
          kind: 'plugin',
          cwd: null,
          pluginId: 'inno-core@synced',
          server: 'nope'
        }
      },
      deps
    )
    for (const [name, result] of Object.entries(resolved)) {
      expect(result, name).toEqual({ ok: false, reason: 'unknown_mcp_server' })
    }
    expect(Object.keys(resolved)).toHaveLength(8)
  })

  it('stores a new server only when it keeps to the rules, checked again here', async () => {
    const { deps } = await setup()
    const resolved = await resolveMcpServerSources(
      {
        good: {
          kind: 'new',
          config: { type: 'stdio', command: 'npx', args: ['-y', 'x'], env: { T: '${T}' } }
        },
        leaky: {
          kind: 'new',
          config: { type: 'stdio', command: 'npx', args: [], env: { T: 'ghp_s3cret' } }
        },
        'bad name': { kind: 'new', config: { type: 'sse', url: 'https://x', headers: {} } }
      },
      deps
    )
    expect(resolved).toEqual({
      good: { ok: true, config: { command: 'npx', args: ['-y', 'x'], env: { T: '${T}' } } },
      leaky: { ok: false, reason: 'invalid_mcp_server' },
      'bad name': { ok: false, reason: 'invalid_mcp_server' }
    })
  })

  it('answers unknown when reading throws', async () => {
    const { deps } = await setup()
    const failing: McpCopyDeps = {
      ...deps,
      readPlugins: async () => {
        throw new Error('disk gone')
      }
    }
    expect(
      await resolveMcpServerSources(
        { p: { kind: 'plugin', cwd: null, pluginId: 'a@m', server: 'p' } },
        failing
      )
    ).toEqual({ p: { ok: false, reason: 'unknown_mcp_server' } })
  })
})
