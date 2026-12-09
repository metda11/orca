import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readProfileRuns } from '../../claude-usage/loadout/profile-run-registry'
import { prepareAgentProfileForPtySpawn } from './agent-profile-spawn-preparation'

vi.mock('../configuration/claude-sideload-policy', () => ({
  readClaudeSideloadDisabled: () => Promise.resolve(false)
}))

const plugin = (id: string, scope: 'user' | 'synced') => ({
  id,
  name: id.slice(0, id.indexOf('@')),
  marketplace: id.slice(id.indexOf('@') + 1),
  scope,
  enabled: true,
  installPath: `/plugins/${id}`,
  dependencies: [],
  skills: [],
  agents: [],
  commands: [],
  mcpServers: []
})

vi.mock('../plugin-inventory/claude-plugin-inventory', () => ({
  readClaudePluginInventory: () =>
    Promise.resolve({
      configDir: '/claude',
      cwd: null,
      plugins: [
        plugin('lean@m', 'user'),
        plugin('playwright@official', 'user'),
        plugin('inno-core@synced', 'synced')
      ],
      workspaceMcpServers: [],
      readAt: 0
    })
}))

let root: string | null = null
afterEach(async () => {
  if (root) {
    await rm(root, { recursive: true, force: true })
    root = null
  }
})

const settings = {
  agentProfiles: [
    { id: 'p1', name: 'P', mcpServers: { s: { command: 'x' } } },
    { id: 'acc', name: 'A', accountId: 'acct' },
    { id: 'gone', name: 'G', pluginDirs: ['/orca-test-no-such-plugin-dir'] },
    { id: 'lean', name: 'L', enabledPlugins: ['lean@m'] }
  ]
}

describe('prepareAgentProfileForPtySpawn', () => {
  it('refuses ids that could escape the profile folder before touching disk', async () => {
    await expect(
      prepareAgentProfileForPtySpawn({ profileId: '../x', settings, userDataDir: '/nowhere' })
    ).rejects.toThrow('agent_profile_id_invalid')
    await expect(
      prepareAgentProfileForPtySpawn({ profileId: 7, settings, userDataDir: '/nowhere' })
    ).rejects.toThrow('agent_profile_id_invalid')
  })

  it('refuses remote hosts and managed accounts instead of starting a mismatched agent', async () => {
    await expect(
      prepareAgentProfileForPtySpawn({
        profileId: 'p1',
        connectionId: 'ssh1',
        settings,
        userDataDir: '/n'
      })
    ).rejects.toThrow('agent_profile_host_unsupported')
    await expect(
      prepareAgentProfileForPtySpawn({ profileId: 'acc', settings, userDataDir: '/n' })
    ).rejects.toThrow('agent_profile_account_unsupported')
  })

  it('writes the files the plan points at', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-profile-'))
    await prepareAgentProfileForPtySpawn({ profileId: 'p1', settings, userDataDir: root })
    const mcp = await readFile(join(root, 'agent-profiles', 'p1', 'mcp.json'), 'utf8')
    expect(JSON.parse(mcp)).toEqual({ mcpServers: { s: { command: 'x' } } })
  })

  it('writes an unnamed org-synced plugin off and expects no org plugin in the run (#177)', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-profile-'))
    await prepareAgentProfileForPtySpawn({ profileId: 'lean', settings, userDataDir: root })
    const written = await readFile(join(root, 'agent-profiles', 'lean', 'settings.json'), 'utf8')
    expect(JSON.parse(written)).toEqual({
      enabledPlugins: { 'lean@m': true, 'playwright@official': false, 'inno-core@synced': false }
    })
    const [run] = await readProfileRuns(root)
    expect(run.soll).toMatchObject({ enabledPlugins: ['lean'], orgPlugins: [] })
  })

  it('blocks the start, naming what is wrong, and writes nothing', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-profile-'))
    await expect(
      prepareAgentProfileForPtySpawn({ profileId: 'gone', settings, userDataDir: root })
    ).rejects.toThrow('/orca-test-no-such-plugin-dir does not exist')
    await expect(readFile(join(root, 'agent-profiles', 'gone', 'settings.json'))).rejects.toThrow()
  })
})
