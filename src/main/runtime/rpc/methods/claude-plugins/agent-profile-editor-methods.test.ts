import { describe, expect, it } from 'vitest'
import type { ClaudeAgentProfile } from '../../../../../shared/agent-profile/agent-profile-types'
import {
  PROFILE_EDITOR_CATALOG_METHOD as catalogMethod,
  PROFILE_EDITOR_MCP_COPIES_METHOD as copiesMethod,
  PROFILE_EDITOR_RESET_DEFAULT_METHOD as resetMethod,
  PROFILE_EDITOR_SAVE_METHOD as saveMethod,
  PROFILE_EDITOR_TAKE_TARGET_METHOD as takeTargetMethod
} from './agent-profile-editor-methods'
import { profileEditorTarget } from '../../../../claude/agent-profile/profile-editor-target'
import { DEFAULT_AGENT_PROFILES } from '../../../../../shared/agent-profile/default-agent-profiles'

const SECRET: ClaudeAgentProfile = {
  id: 'secret',
  name: 'Secret',
  mcpServers: { db: { command: 'db', env: { TOKEN: 's3cret' } } }
}

function fakeContext(initial: ClaudeAgentProfile[] | null) {
  let settings: { agentProfiles: ClaudeAgentProfile[] } = { agentProfiles: initial ?? [] }
  const store =
    initial === null
      ? { getSettings: () => settings }
      : {
          getSettings: () => settings,
          updateSettings: (patch: Partial<typeof settings>) => {
            settings = { ...settings, ...patch }
          }
        }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handlers read only runtime.requireStore().
  const ctx = { runtime: { requireStore: () => store } } as never
  return { ctx, settings: () => settings }
}

const fields = { name: 'Copy', enabledPlugins: null, mcpServerNames: ['db'] }

describe('profile editor RPC methods', () => {
  it('declare the permissions the editor needs: reading as workspace, writing as settings-write', () => {
    expect([catalogMethod.name, catalogMethod.permission]).toEqual([
      'claudePlugins.profileEditorCatalog',
      'workspace'
    ])
    expect([saveMethod.name, saveMethod.permission]).toEqual([
      'claudePlugins.profileEditorSave',
      'settings-write'
    ])
  })

  it('refuses a save that names fields the editor does not own', () => {
    const base = { mode: 'create', id: 'x', fields }
    expect(saveMethod.params.safeParse(base).success).toBe(true)
    expect(
      saveMethod.params.safeParse({ ...base, fields: { ...fields, model: 'opus' } }).success
    ).toBe(false)
    expect(saveMethod.params.safeParse({ ...base, accountId: 'acc' }).success).toBe(false)
    expect(saveMethod.params.safeParse({ ...base, baseDigest: 'not-hex' }).success).toBe(false)
  })

  it('takes a source per server name, but no config of a workspace or plugin server', () => {
    const base = { mode: 'create', id: 'x', fields: { ...fields, mcpServerNames: ['repo', 'new'] } }
    const sources = {
      repo: { kind: 'workspace', cwd: '/w', name: 'repo' },
      new: { kind: 'new', config: { type: 'stdio', command: 'x', args: [], env: {} } }
    }
    const withSources = (value: unknown) => ({
      ...base,
      fields: { ...base.fields, mcpServerSources: value }
    })
    expect(saveMethod.params.safeParse(withSources(sources)).success).toBe(true)
    expect(
      saveMethod.params.safeParse(
        withSources({ repo: { ...sources.repo, config: { command: 'x' } } })
      ).success
    ).toBe(false)
    expect(
      saveMethod.params.safeParse(
        withSources({ new: { kind: 'new', config: { command: 'x', env: { T: 's3cret' } } } })
      ).success
    ).toBe(false)
  })

  it('takes a list of own servers to copy again, by name only (#120)', () => {
    const base = {
      mode: 'update',
      id: 'x',
      baseDigest: 'a'.repeat(64),
      fields: {
        ...fields,
        mcpServerNames: ['repo'],
        mcpServerSources: { repo: { kind: 'workspace', cwd: '/w', name: 'repo' } }
      }
    }
    const withRecopy = (value: unknown) => ({
      ...base,
      fields: { ...base.fields, mcpServerRecopy: value }
    })
    expect(saveMethod.params.safeParse(withRecopy(['repo'])).success).toBe(true)
    expect(saveMethod.params.safeParse(withRecopy('repo')).success).toBe(false)
    expect(saveMethod.params.safeParse(withRecopy([{ repo: { command: 'x' } }])).success).toBe(
      false
    )
  })

  it('compares copies as workspace reader, for a folder or none, and needs a store (#120)', async () => {
    expect([copiesMethod.name, copiesMethod.permission]).toEqual([
      'claudePlugins.profileEditorMcpCopies',
      'workspace'
    ])
    expect(copiesMethod.params.safeParse({}).success).toBe(true)
    expect(copiesMethod.params.safeParse({ cwd: '/work' }).success).toBe(true)
    expect(copiesMethod.params.safeParse({ cwd: '' }).success).toBe(false)
    expect(copiesMethod.params.safeParse({ cwd: '/work', profileId: 'x' }).success).toBe(false)
    // Profiles without servers: nothing to compare, nothing read.
    const { ctx } = fakeContext([{ id: 'plain', name: 'Plain' }])
    expect(await copiesMethod.handler(copiesMethod.params.parse({}), ctx)).toEqual({
      stale: {},
      changedKeys: {}
    })
    await expect(
      copiesMethod.handler(copiesMethod.params.parse({}), fakeContext(null).ctx)
    ).rejects.toThrow()
  })

  it('copies a new server into the profile and answers with its name only', async () => {
    const { ctx, settings } = fakeContext([SECRET])
    const saved = await saveMethod.handler(
      saveMethod.params.parse({
        mode: 'create',
        id: 'fresh',
        fields: {
          name: 'Fresh',
          enabledPlugins: null,
          mcpServerNames: ['tool'],
          mcpServerSources: {
            tool: {
              kind: 'new',
              config: { type: 'stdio', command: 'tool-server', args: [], env: { T: '${T}' } }
            }
          }
        }
      }),
      ctx
    )
    expect(saved).toMatchObject({ ok: true, profile: { mcpServerNames: ['tool'] } })
    expect(JSON.stringify(saved)).not.toContain('tool-server')
    expect(settings().agentProfiles.find((profile) => profile.id === 'fresh')?.mcpServers).toEqual({
      tool: { command: 'tool-server', env: { T: '${T}' } }
    })
  })

  it('never returns an MCP config, neither in the catalog nor after a save, but stores it', async () => {
    const { ctx, settings } = fakeContext([SECRET])
    const catalog = await catalogMethod.handler(catalogMethod.params.parse({}), ctx)
    expect(JSON.stringify(catalog)).not.toContain('s3cret')

    const saved = await saveMethod.handler(
      saveMethod.params.parse({ mode: 'create', id: 'copy', baseId: 'secret', fields }),
      ctx
    )
    expect(saved).toMatchObject({ ok: true, profile: { id: 'copy', mcpServerNames: ['db'] } })
    expect(JSON.stringify(saved)).not.toContain('s3cret')
    const stored = settings().agentProfiles
    expect(stored.find((profile) => profile.id === 'copy')?.mcpServers).toEqual(SECRET.mcpServers)
  })

  it('answers unavailable when the runtime has no writable store', async () => {
    const { ctx } = fakeContext(null)
    expect(
      await saveMethod.handler(
        saveMethod.params.parse({
          mode: 'create',
          id: 'x',
          fields: { ...fields, mcpServerNames: null }
        }),
        ctx
      )
    ).toEqual({ ok: false, reason: 'unavailable' })
    await expect(catalogMethod.handler(catalogMethod.params.parse({}), ctx)).rejects.toThrow()
  })

  it('resets an edited default copy and keeps the edited version as <id>-edited', async () => {
    const template = DEFAULT_AGENT_PROFILES[0]
    const { ctx, settings } = fakeContext([{ ...template, name: 'Mine' }])
    expect([resetMethod.name, resetMethod.permission]).toEqual([
      'claudePlugins.profileEditorResetDefault',
      'settings-write'
    ])
    expect(resetMethod.params.safeParse({ id: template.id, extra: 1 }).success).toBe(false)

    const answer = await resetMethod.handler(resetMethod.params.parse({ id: template.id }), ctx)
    expect(answer).toEqual({ ok: true, backupId: `${template.id}-edited` })
    const ids = settings().agentProfiles.map((profile) => profile.id)
    expect(ids).toEqual([template.id, `${template.id}-edited`])
    expect(settings().agentProfiles[0].name).toBe(template.name)
  })

  it('refuses a reset for an id without a template, and without a writable store', async () => {
    const { ctx } = fakeContext([])
    expect(await resetMethod.handler(resetMethod.params.parse({ id: 'mine' }), ctx)).toEqual({
      ok: false,
      reason: 'unknown_default'
    })
    const readOnly = fakeContext(null)
    expect(
      await resetMethod.handler(resetMethod.params.parse({ id: 'orca-plan' }), readOnly.ctx)
    ).toEqual({ ok: false, reason: 'unavailable' })
  })
  it('hands the worker the target the picker offered, once, through the same slot', async () => {
    const { ctx } = fakeContext([])
    expect(profileEditorTarget.offer('worker')).toBe(true)
    const params = takeTargetMethod.params.parse({})
    expect(await takeTargetMethod.handler(params, ctx)).toEqual({ profileId: 'worker' })
    expect(await takeTargetMethod.handler(params, ctx)).toEqual({ profileId: null })
  })
})
