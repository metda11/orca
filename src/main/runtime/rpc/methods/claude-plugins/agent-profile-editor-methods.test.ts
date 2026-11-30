import { describe, expect, it } from 'vitest'
import type { ClaudeAgentProfile } from '../../../../../shared/agent-profile/agent-profile-types'
import { AGENT_PROFILE_EDITOR_METHODS } from './agent-profile-editor-methods'

const [catalogMethod, saveMethod] = AGENT_PROFILE_EDITOR_METHODS

const SECRET: ClaudeAgentProfile = {
  id: 'secret',
  name: 'Secret',
  mcpServers: { db: { command: 'db', env: { TOKEN: 's3cret' } } }
}

function fakeContext(initial: ClaudeAgentProfile[] | null) {
  let settings: Record<string, unknown> = { agentProfiles: initial ?? [] }
  const store =
    initial === null
      ? { getSettings: () => settings }
      : {
          getSettings: () => settings,
          updateSettings: (patch: Record<string, unknown>) => {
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
    const stored = settings().agentProfiles as ClaudeAgentProfile[]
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
})
