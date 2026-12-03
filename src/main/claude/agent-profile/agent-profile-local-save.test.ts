import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import {
  agentProfileDigest,
  seedDefaultAgentProfiles,
  type AgentProfileSettingsStore
} from './agent-profile-catalog-service'
import { loadAgentProfileEditorCatalog } from './agent-profile-editor-catalog'
import { saveLocalAgentProfile } from './agent-profile-local-save'
import { isWorkspaceMcpServerApproved, localSettingsAreOwn } from './agent-profile-mcp-approval'
import { defaultMcpCopyDeps, resolveMcpServerSources } from './agent-profile-mcp-copy'
import { readPluginMetadataFile } from '../../skills/discovery/plugin-skill-metadata'

const TEMPLATE: ClaudeAgentProfile = { id: 'tpl', name: 'Template', permissionMode: 'plan' }
const MINE: ClaudeAgentProfile = {
  id: 'mine',
  name: 'Mine',
  model: 'opus',
  allowedTools: ['Read'],
  enabledPlugins: ['a@m'],
  mcpServers: { db: { command: 'db-server', env: { TOKEN: 's3cret' } }, web: { url: 'https://w' } }
}
const LINKED: ClaudeAgentProfile = { id: 'linked', name: 'Linked', accountId: 'acc-1' }
const fields = { name: 'Mine 2', enabledPlugins: ['a@m', 'b@m'], mcpServerNames: ['web'] }

type Settings = ReturnType<AgentProfileSettingsStore['getSettings']>

function makeStore(initial: Settings) {
  let settings = initial
  let writes = 0
  const store: AgentProfileSettingsStore = {
    getSettings: () => settings,
    updateSettings: (patch) => {
      writes += 1
      settings = { ...settings, ...patch }
    }
  }
  return { store, snapshot: () => structuredClone(settings), writes: () => writes }
}

const seeded = (extra: Partial<Settings> = {}): Settings => ({
  agentProfiles: [MINE, LINKED, structuredClone(TEMPLATE)],
  agentProfileDefaultBaselines: { tpl: agentProfileDigest(TEMPLATE) },
  ...extra
})

let dirs: string[] = []
async function centralDir(profiles: ClaudeAgentProfile[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'orca-editor-central-'))
  dirs.push(dir)
  for (const profile of profiles) {
    await writeFile(join(dir, `${profile.id}.json`), JSON.stringify(profile))
  }
  return dir
}
afterEach(async () => {
  await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })))
  dirs = []
})

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the test feeds deliberately malformed input past the type checker.
const malformed = <T>(value: unknown): T => value as T

const deps = { templates: [TEMPLATE] }
const update = { mode: 'update' as const, id: 'mine', baseDigest: agentProfileDigest(MINE), fields }

describe('saveLocalAgentProfile', () => {
  it('creates a profile at the end and returns the digest of what it stored', async () => {
    const { store, snapshot } = makeStore(seeded())
    const result = await saveLocalAgentProfile(
      store,
      {
        mode: 'create',
        id: 'fresh',
        fields: { name: 'Fresh', enabledPlugins: [], mcpServerNames: null }
      },
      deps
    )
    const stored = snapshot().agentProfiles!
    expect(stored.map((profile) => profile.id)).toEqual(['mine', 'linked', 'tpl', 'fresh'])
    expect(stored[3]).toEqual({ id: 'fresh', name: 'Fresh', enabledPlugins: [] })
    expect(result).toEqual({ ok: true, profile: stored[3], digest: agentProfileDigest(stored[3]) })
  })

  it('copies the other fields and the chosen server configs from the base profile', async () => {
    const { store, snapshot } = makeStore(seeded())
    await saveLocalAgentProfile(
      store,
      {
        mode: 'create',
        id: 'mine-copy',
        baseId: 'linked',
        fields: { name: 'L', enabledPlugins: null, mcpServerNames: null }
      },
      deps
    )
    expect(snapshot().agentProfiles![3]).toEqual({ id: 'mine-copy', name: 'L' })
    await saveLocalAgentProfile(
      store,
      { mode: 'create', id: 'mine-2', baseId: 'mine', fields },
      deps
    )
    expect(snapshot().agentProfiles![4]).toEqual({
      id: 'mine-2',
      name: 'Mine 2',
      model: 'opus',
      allowedTools: ['Read'],
      enabledPlugins: ['a@m', 'b@m'],
      mcpServers: { web: { url: 'https://w' } }
    })
  })

  it('updates only that profile, keeps the other fields and every other profile untouched', async () => {
    const { store, snapshot } = makeStore(seeded())
    const before = snapshot()
    const result = await saveLocalAgentProfile(store, update, deps)
    const after = snapshot().agentProfiles!
    expect(after[0]).toEqual({
      id: 'mine',
      name: 'Mine 2',
      model: 'opus',
      allowedTools: ['Read'],
      enabledPlugins: ['a@m', 'b@m'],
      mcpServers: { web: { url: 'https://w' } }
    })
    expect(after.slice(1)).toEqual(before.agentProfiles!.slice(1))
    expect(after[1]).toEqual(LINKED)
    expect(result).toMatchObject({ ok: true, digest: agentProfileDigest(after[0]) })
  })

  const refused = async (
    name: string,
    run: (store: AgentProfileSettingsStore) => ReturnType<typeof saveLocalAgentProfile>,
    reason: string,
    initial: Settings = seeded()
  ) => {
    const { store, snapshot, writes } = makeStore(initial)
    const before = snapshot()
    expect(await run(store), name).toEqual({ ok: false, reason })
    expect(snapshot(), name).toEqual(before)
    expect(writes(), name).toBe(0)
  }

  it('refuses without touching the store', async () => {
    await refused(
      'default update',
      (s) =>
        saveLocalAgentProfile(
          s,
          { ...update, id: 'tpl', baseDigest: agentProfileDigest(TEMPLATE) },
          deps
        ),
      'default_read_only'
    )
    await refused(
      'reserved id',
      (s) => saveLocalAgentProfile(s, { mode: 'create', id: 'tpl', fields }, deps),
      'reserved_default_id',
      { agentProfiles: [], agentProfileDefaultBaselines: { tpl: 'x' } }
    )
    await refused(
      'account update',
      (s) =>
        saveLocalAgentProfile(
          s,
          { ...update, id: 'linked', baseDigest: agentProfileDigest(LINKED) },
          deps
        ),
      'account_profile'
    )
    await refused(
      'account in draft',
      (s) =>
        saveLocalAgentProfile(
          s,
          { ...update, fields: malformed({ ...fields, accountId: 'acc-9' }) },
          deps
        ),
      'account_profile'
    )
    await refused(
      'id taken',
      (s) => saveLocalAgentProfile(s, { mode: 'create', id: 'mine', fields }, deps),
      'id_taken'
    )
    await refused(
      'missing',
      (s) => saveLocalAgentProfile(s, { ...update, id: 'nope' }, deps),
      'not_found'
    )
    await refused(
      'missing base',
      (s) =>
        saveLocalAgentProfile(
          s,
          { mode: 'create', id: 'x', baseId: 'nope', fields: { ...fields, mcpServerNames: null } },
          deps
        ),
      'not_found'
    )
    await refused(
      'stale digest',
      (s) => saveLocalAgentProfile(s, { ...update, baseDigest: 'stale' }, deps),
      'conflict'
    )
    await refused(
      'no digest',
      (s) => saveLocalAgentProfile(s, { ...update, baseDigest: undefined }, deps),
      'conflict'
    )
    await refused(
      'unknown server',
      (s) =>
        saveLocalAgentProfile(
          s,
          { ...update, fields: { ...fields, mcpServerNames: ['zzz'] } },
          deps
        ),
      'unknown_mcp_server'
    )
  })

  it('refuses invalid input: empty name, unsafe id, wrong types', async () => {
    await refused(
      'empty name',
      (s) => saveLocalAgentProfile(s, { ...update, fields: { ...fields, name: '   ' } }, deps),
      'invalid_profile'
    )
    await refused(
      'unsafe id',
      (s) => saveLocalAgentProfile(s, { mode: 'create', id: '../x', fields }, deps),
      'invalid_profile'
    )
    await refused(
      'wrong type',
      (s) =>
        saveLocalAgentProfile(s, { ...update, fields: malformed({ ...fields, name: 5 }) }, deps),
      'invalid_profile'
    )
    await refused(
      'wrong list',
      (s) =>
        saveLocalAgentProfile(
          s,
          { ...update, fields: malformed({ ...fields, enabledPlugins: [1] }) },
          deps
        ),
      'invalid_profile'
    )
  })

  it('ignores fields the editor does not own', async () => {
    const { store, snapshot } = makeStore(seeded())
    await saveLocalAgentProfile(
      store,
      { ...update, fields: malformed({ ...fields, model: 'haiku', allowedTools: [] }) },
      deps
    )
    expect(snapshot().agentProfiles![0]).toMatchObject({ model: 'opus', allowedTools: ['Read'] })
  })

  it('refuses an id the central folder holds, also one that only shadows a local profile', async () => {
    const dir = await centralDir([
      { id: 'mine', name: 'Central Mine' },
      { id: 'shared', name: 'S' }
    ])
    const initial = seeded({ agentProfileCentralDir: dir })
    await refused(
      'shadowed local',
      (s) => saveLocalAgentProfile(s, update, deps),
      'central_id',
      initial
    )
    await refused(
      'central create',
      (s) => saveLocalAgentProfile(s, { mode: 'create', id: 'shared', fields }, deps),
      'central_id',
      initial
    )
  })

  it('does not lose a settings write that lands while the central folder is being read', async () => {
    const { store, snapshot } = makeStore(seeded({ agentProfileCentralDir: '/central' }))
    const result = await saveLocalAgentProfile(
      store,
      {
        mode: 'create',
        id: 'fresh',
        fields: { name: 'Fresh', enabledPlugins: null, mcpServerNames: null }
      },
      {
        ...deps,
        readCentral: async () => {
          store.updateSettings({
            agentProfiles: [...snapshot().agentProfiles!, { id: 'racer', name: 'Racer' }]
          })
          return { profiles: [], warnings: [] }
        }
      }
    )
    expect(result.ok).toBe(true)
    expect(snapshot().agentProfiles!.map((profile) => profile.id)).toEqual([
      'mine',
      'linked',
      'tpl',
      'racer',
      'fresh'
    ])
  })
})

describe('saveLocalAgentProfile with MCP sources', () => {
  // The user approved `repo` in Claude (its prompt writes the local settings), not `shady`.
  async function workspace(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'orca-editor-workspace-'))
    dirs.push(dir)
    await writeFile(
      join(dir, '.mcp.json'),
      JSON.stringify({
        mcpServers: {
          repo: { command: 'repo-server', env: { TOKEN: 's3cret' } },
          shady: { command: 'shady-server' }
        }
      })
    )
    await mkdir(join(dir, '.claude'))
    await writeFile(
      join(dir, '.claude', 'settings.local.json'),
      JSON.stringify({ enabledMcpjsonServers: ['repo'] })
    )
    return dir
  }

  // The real copy and approval check, kept off the Claude settings of the machine running the test.
  const mcpDeps = {
    ...deps,
    resolveMcpSources: (sources: Parameters<typeof resolveMcpServerSources>[0]) =>
      resolveMcpServerSources(sources, {
        ...defaultMcpCopyDeps,
        isWorkspaceServerApproved: (cwd, name) =>
          isWorkspaceMcpServerApproved(cwd, name, {
            readText: readPluginMetadataFile,
            configDir: () => join(cwd, 'no-claude-config'),
            managedSettingsFile: () => join(cwd, 'no-managed-settings.json'),
            localSettingsAreOwn
          })
      })
  }

  it('copies a workspace server into the profile and answers with its name only', async () => {
    const { store, snapshot } = makeStore(seeded())
    const cwd = await workspace()
    const result = await saveLocalAgentProfile(
      store,
      {
        ...update,
        fields: {
          ...fields,
          mcpServerNames: ['web', 'repo'],
          mcpServerSources: { repo: { kind: 'workspace', cwd, name: 'repo' } }
        }
      },
      mcpDeps
    )
    expect(snapshot().agentProfiles![0].mcpServers).toEqual({
      web: { url: 'https://w' },
      repo: { command: 'repo-server', env: { TOKEN: 's3cret' } }
    })
    expect(result.ok).toBe(true)
  })

  it('stores a new server with its ${VAR} references', async () => {
    const { store, snapshot } = makeStore(seeded())
    await saveLocalAgentProfile(
      store,
      {
        mode: 'create',
        id: 'fresh',
        fields: {
          name: 'Fresh',
          enabledPlugins: null,
          mcpServerNames: ['tracker'],
          mcpServerSources: {
            tracker: {
              kind: 'new',
              config: {
                type: 'http',
                url: 'https://t.test/mcp',
                headers: { Authorization: 'Bearer ${TRACKER_TOKEN}' }
              }
            }
          }
        }
      },
      deps
    )
    expect(snapshot().agentProfiles![3]).toEqual({
      id: 'fresh',
      name: 'Fresh',
      mcpServers: {
        tracker: {
          type: 'http',
          url: 'https://t.test/mcp',
          headers: { Authorization: 'Bearer ${TRACKER_TOKEN}' }
        }
      }
    })
  })

  it('refuses a new server with a value written out, and a pick that is gone, without a write', async () => {
    const leaky = {
      kind: 'new' as const,
      config: { type: 'stdio' as const, command: 'x', args: [], env: { TOKEN: 'ghp_s3cret' } }
    }
    await refusedWith(
      (s) =>
        saveLocalAgentProfile(
          s,
          {
            ...update,
            fields: { ...fields, mcpServerNames: ['leak'], mcpServerSources: { leak: leaky } }
          },
          deps
        ),
      'invalid_mcp_server'
    )
    const cwd = await workspace()
    await mkdir(join(cwd, 'sub'))
    await refusedWith(
      (s) =>
        saveLocalAgentProfile(
          s,
          {
            ...update,
            fields: {
              ...fields,
              mcpServerNames: ['repo'],
              mcpServerSources: { repo: { kind: 'workspace', cwd: join(cwd, 'sub'), name: 'repo' } }
            }
          },
          mcpDeps
        ),
      'unknown_mcp_server'
    )
  })

  it('refuses a workspace server the user has not approved in Claude, without a write', async () => {
    const cwd = await workspace()
    await refusedWith(
      (s) =>
        saveLocalAgentProfile(
          s,
          {
            ...update,
            fields: {
              ...fields,
              mcpServerNames: ['shady'],
              mcpServerSources: { shady: { kind: 'workspace', cwd, name: 'shady' } }
            }
          },
          mcpDeps
        ),
      'unapproved_mcp_server'
    )
  })

  describe('copying an own server again (#120)', () => {
    // An earlier copy of `repo` and `shady`, from before their `.mcp.json` changed.
    const OLD: ClaudeAgentProfile = {
      ...MINE,
      mcpServers: { ...MINE.mcpServers, repo: { command: 'repo-old' }, shady: { command: 'old' } }
    }
    const store = () =>
      makeStore(seeded({ agentProfiles: [OLD, LINKED, structuredClone(TEMPLATE)] }))
    const request = (cwd: string, extra: Record<string, unknown>) => ({
      ...update,
      baseDigest: agentProfileDigest(OLD),
      fields: {
        ...fields,
        mcpServerNames: ['web', 'repo'],
        mcpServerSources: { repo: { kind: 'workspace' as const, cwd, name: 'repo' } },
        ...extra
      }
    })

    it('replaces the stored copy with what the source holds now, only when asked', async () => {
      const cwd = await workspace()
      const kept = store()
      await saveLocalAgentProfile(kept.store, request(cwd, {}), mcpDeps)
      expect(kept.snapshot().agentProfiles![0].mcpServers!.repo).toEqual({ command: 'repo-old' })
      const fresh = store()
      const result = await saveLocalAgentProfile(
        fresh.store,
        request(cwd, { mcpServerRecopy: ['repo'] }),
        mcpDeps
      )
      expect(fresh.snapshot().agentProfiles![0].mcpServers).toEqual({
        web: { url: 'https://w' },
        repo: { command: 'repo-server', env: { TOKEN: 's3cret' } }
      })
      expect(result.ok).toBe(true)
    })

    it('refuses to copy again from a workspace server the user has not approved, without a write', async () => {
      const cwd = await workspace()
      const { store: s, snapshot, writes } = store()
      const before = snapshot()
      expect(
        await saveLocalAgentProfile(
          s,
          request(cwd, {
            mcpServerNames: ['shady'],
            mcpServerSources: { shady: { kind: 'workspace', cwd, name: 'shady' } },
            mcpServerRecopy: ['shady']
          }),
          mcpDeps
        )
      ).toEqual({ ok: false, reason: 'unapproved_mcp_server' })
      expect(snapshot()).toEqual(before)
      expect(writes()).toBe(0)
    })

    it('refuses a list that is not a list of names', async () => {
      const cwd = await workspace()
      const { store: s } = store()
      expect(
        await saveLocalAgentProfile(
          s,
          request(cwd, { mcpServerRecopy: malformed<string[]>('repo') }),
          mcpDeps
        )
      ).toEqual({ ok: false, reason: 'invalid_profile' })
    })
  })

  it('reads no source while the MCP scope stays at Claude’s default', async () => {
    const { store } = makeStore(seeded())
    let asked = 0
    await saveLocalAgentProfile(
      store,
      {
        ...update,
        fields: {
          ...fields,
          mcpServerNames: null,
          mcpServerSources: { repo: { kind: 'workspace', cwd: '/w', name: 'repo' } }
        }
      },
      {
        ...deps,
        resolveMcpSources: async (sources) => {
          asked += Object.keys(sources).length
          return {}
        }
      }
    )
    expect(asked).toBe(0)
  })
})

async function refusedWith(
  run: (store: AgentProfileSettingsStore) => ReturnType<typeof saveLocalAgentProfile>,
  reason: string
): Promise<void> {
  const { store, snapshot, writes } = makeStore(seeded())
  const before = snapshot()
  expect(await run(store)).toEqual({ ok: false, reason })
  expect(snapshot()).toEqual(before)
  expect(writes()).toBe(0)
}

describe('loadAgentProfileEditorCatalog', () => {
  it('hands out digests that save, and one that conflicts once someone else changed the profile', async () => {
    const { store } = makeStore(seeded())
    const catalog = await loadAgentProfileEditorCatalog(store, { templates: [TEMPLATE] })
    const entry = catalog.entries.find((candidate) => candidate.profile.id === 'mine')!
    expect(
      await saveLocalAgentProfile(store, { ...update, baseDigest: entry.digest }, deps)
    ).toMatchObject({
      ok: true
    })

    const { store: other } = makeStore(seeded())
    const stale = (
      await loadAgentProfileEditorCatalog(other, { templates: [TEMPLATE] })
    ).entries.find((candidate) => candidate.profile.id === 'mine')!
    other.updateSettings({
      agentProfiles: other
        .getSettings()
        .agentProfiles!.map((profile) =>
          profile.id === 'mine' ? { ...profile, model: 'haiku' } : profile
        )
    })
    expect(
      await saveLocalAgentProfile(other, { ...update, baseDigest: stale.digest }, deps)
    ).toEqual({
      ok: false,
      reason: 'conflict'
    })
  })

  it('never lets an MCP config value reach the panel and marks who may be edited', async () => {
    const { store } = makeStore(seeded())
    const catalog = await loadAgentProfileEditorCatalog(store, { templates: [TEMPLATE] })
    expect(JSON.stringify(catalog)).not.toContain('s3cret')
    expect(JSON.stringify(catalog)).not.toContain('db-server')
    const byId = Object.fromEntries(catalog.entries.map((entry) => [entry.profile.id, entry]))
    expect(byId.mine.profile.mcpServerNames).toEqual(['db', 'web'])
    expect(byId.mine.profile).not.toHaveProperty('mcpServers')
    expect(byId.mine.editability).toEqual({ kind: 'editable' })
    expect(byId.linked.editability).toEqual({ kind: 'copy-only', reason: 'account' })
    expect(byId.tpl.editability).toEqual({ kind: 'copy-only', reason: 'default' })
    expect(catalog.takenIds).toEqual(expect.arrayContaining(['mine', 'linked', 'tpl']))
  })

  it('counts central and hidden local ids as taken', async () => {
    const dir = await centralDir([
      { id: 'mine', name: 'C' },
      { id: 'only-central', name: 'C2' }
    ])
    const { store } = makeStore(seeded({ agentProfileCentralDir: dir }))
    const catalog = await loadAgentProfileEditorCatalog(store, { templates: [TEMPLATE] })
    expect(catalog.takenIds).toEqual(expect.arrayContaining(['mine', 'only-central', 'linked']))
    // The hidden local "mine" is not a catalog entry, but its id is still taken.
    expect(catalog.entries.filter((entry) => entry.profile.id === 'mine')).toHaveLength(1)
  })

  it('passes the central folder warnings on by file name, not by content', async () => {
    const dir = await centralDir([{ id: 'team', name: 'Team' }])
    await writeFile(join(dir, 'broken.json'), '{"secret": "value"')
    const { store } = makeStore(seeded({ agentProfileCentralDir: dir }))
    const catalog = await loadAgentProfileEditorCatalog(store, { templates: [TEMPLATE] })
    expect(catalog.warnings).toEqual([{ code: 'central_profile_invalid', file: 'broken.json' }])
    expect(JSON.stringify(catalog.warnings)).not.toContain('secret')
  })

  it('warns, and still lists the local profiles, when the central folder cannot be read', async () => {
    const missing = join(tmpdir(), 'orca-editor-central-missing-74')
    const { store } = makeStore(seeded({ agentProfileCentralDir: missing }))
    const catalog = await loadAgentProfileEditorCatalog(store, { templates: [TEMPLATE] })
    expect(catalog.warnings).toEqual([{ code: 'central_folder_unreadable', path: missing }])
    expect(catalog.entries.map((entry) => entry.profile.id)).toContain('mine')
  })
})

describe('seed interplay', () => {
  it('seeding after a save keeps the saved profiles', async () => {
    const { store, snapshot } = makeStore({})
    seedDefaultAgentProfiles(store, [TEMPLATE])
    await saveLocalAgentProfile(
      store,
      {
        mode: 'create',
        id: 'fresh',
        fields: { name: 'F', enabledPlugins: null, mcpServerNames: null }
      },
      deps
    )
    seedDefaultAgentProfiles(store, [TEMPLATE])
    expect(snapshot().agentProfiles!.map((profile) => profile.id)).toEqual(['tpl', 'fresh'])
  })
})
