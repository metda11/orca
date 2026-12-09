import { describe, expect, it } from 'vitest'
import type { ClaudePluginInventoryEntry } from '../../claude-plugins/claude-plugin-inventory'
import { weighProfileContext } from '../profile-context-weight'
import type { AgentProfileDraft } from './agent-profile-editor-types'
import {
  addNewMcpServerToDraft,
  applyEditorFieldsToProfile,
  draftBaseState,
  draftFromProfile,
  editorFieldsOf,
  isAgentProfileDraftDirty,
  newAgentProfileDraft,
  normalizeAgentProfileDraft,
  resetPluginsToClaudeDefault,
  setStrictMcpScope,
  toggleMcpServerInDraft,
  togglePluginInDraft,
  weighableProfile
} from './agent-profile-draft'
import { setMcpServerRecopy } from './agent-profile-mcp-recopy'

const plugin = (
  id: string,
  extra: Partial<ClaudePluginInventoryEntry> = {}
): ClaudePluginInventoryEntry => ({
  id,
  name: id.split('@')[0],
  marketplace: id.split('@')[1],
  scope: 'user',
  enabled: true,
  installPath: `/p/${id}`,
  dependencies: [],
  skills: [],
  agents: [],
  commands: [],
  mcpServers: [],
  ...extra
})

const inventory = {
  plugins: [
    plugin('lean@m'),
    plugin('fat@m', { mcpServers: ['db'] }),
    plugin('off@m', { enabled: false }),
    plugin('org@synced', { scope: 'synced' })
  ],
  workspaceMcpServers: ['repo']
}
const measurements = { 'lean@m': 100, 'fat@m': 900, 'off@m': 50, 'org@synced': 400 }

const blank: AgentProfileDraft = {
  id: 'mine',
  name: 'Mine',
  enabledPlugins: null,
  mcpServerNames: null,
  pluginDirs: [],
  profileMcpServerNames: []
}

const measuredTokens = (draft: AgentProfileDraft) =>
  weighProfileContext(weighableProfile(draft), inventory, measurements).measured.tokens

describe('togglePluginInDraft', () => {
  it('turns the Claude default into an explicit list on the first switch without changing the weight of the rest', () => {
    expect(measuredTokens(blank)).toBe(1400)
    const same = togglePluginInDraft(blank, inventory, 'lean@m', true)
    expect(same.enabledPlugins).toEqual(['lean@m', 'fat@m', 'org@synced'])
    expect(measuredTokens(same)).toBe(1400)

    const without = togglePluginInDraft(blank, inventory, 'fat@m', false)
    expect(without.enabledPlugins).toEqual(['lean@m', 'org@synced'])
    expect(measuredTokens(without)).toBe(500)
  })

  it('adds a plugin that was off by default and never lists the same id twice', () => {
    const on = togglePluginInDraft(blank, inventory, 'off@m', true)
    expect(on.enabledPlugins).toEqual(['lean@m', 'fat@m', 'org@synced', 'off@m'])
    expect(togglePluginInDraft(on, inventory, 'off@m', true).enabledPlugins).toEqual(
      on.enabledPlugins
    )
  })

  it('switches an organization plugin like any other (#177)', () => {
    const off = togglePluginInDraft(blank, inventory, 'org@synced', false)
    expect(off.enabledPlugins).toEqual(['lean@m', 'fat@m'])
    expect(measuredTokens(off)).toBe(1000)
    const listed = { ...blank, enabledPlugins: ['lean@m'] }
    expect(togglePluginInDraft(listed, inventory, 'org@synced', true).enabledPlugins).toEqual([
      'lean@m',
      'org@synced'
    ])
  })

  it('keeps a plugin that is not installed until it is switched off explicitly', () => {
    const listed = { ...blank, enabledPlugins: ['gone@m', 'lean@m'] }
    expect(togglePluginInDraft(listed, inventory, 'lean@m', false).enabledPlugins).toEqual([
      'gone@m'
    ])
    expect(togglePluginInDraft(listed, inventory, 'gone@m', false).enabledPlugins).toEqual([
      'lean@m'
    ])
  })

  it('goes back to the Claude default', () => {
    const listed = { ...blank, enabledPlugins: ['lean@m'] }
    expect(resetPluginsToClaudeDefault(listed).enabledPlugins).toBeNull()
  })
})

describe('strict MCP scope', () => {
  const withServers = { ...blank, mcpServerNames: ['a', 'b'], profileMcpServerNames: ['a', 'b'] }

  it('parks the server names when strict goes off and restores them when it comes back', () => {
    const off = setStrictMcpScope(withServers, null, false)
    expect(off.draft.mcpServerNames).toBeNull()
    expect(off.stash).toEqual(['a', 'b'])
    const on = setStrictMcpScope(off.draft, off.stash, true)
    expect(on.draft.mcpServerNames).toEqual(['a', 'b'])
  })

  it('starts strict mode with no servers when nothing was parked', () => {
    expect(setStrictMcpScope(blank, null, true).draft.mcpServerNames).toEqual([])
  })

  it('switches the profile’s own servers, and a server without a source not at all, only while strict', () => {
    expect(toggleMcpServerInDraft(withServers, 'a', false).mcpServerNames).toEqual(['b'])
    const one = toggleMcpServerInDraft(withServers, 'a', false)
    expect(toggleMcpServerInDraft(one, 'a', true).mcpServerNames).toEqual(['b', 'a'])
    expect(toggleMcpServerInDraft(withServers, 'zzz', true)).toBe(withServers)
    expect(
      toggleMcpServerInDraft({ ...withServers, mcpServerNames: null }, 'a', false).mcpServerNames
    ).toBeNull()
  })

  const repo = { kind: 'workspace' as const, cwd: '/w', name: 'repo' }

  it('records where a workspace or plugin server comes from and forgets it when switched off', () => {
    const on = toggleMcpServerInDraft(withServers, 'repo', true, repo)
    expect(on.mcpServerNames).toEqual(['a', 'b', 'repo'])
    expect(on.mcpServerSources).toEqual({ repo })
    const off = toggleMcpServerInDraft(on, 'repo', false)
    expect(off.mcpServerNames).toEqual(['a', 'b'])
    expect(off.mcpServerSources).toEqual({})
    expect(toggleMcpServerInDraft(blank, 'repo', true, repo)).toBe(blank)
  })

  it('keeps a new server switched off, so it can come back without typing it again', () => {
    const config = { type: 'stdio' as const, command: 'x', args: [], env: {} }
    const added = addNewMcpServerToDraft(withServers, 'tool', config)
    expect(added.mcpServerNames).toEqual(['a', 'b', 'tool'])
    const off = toggleMcpServerInDraft(added, 'tool', false)
    expect(off.mcpServerNames).toEqual(['a', 'b'])
    expect(off.mcpServerSources).toEqual({ tool: { kind: 'new', config } })
    expect(toggleMcpServerInDraft(off, 'tool', true).mcpServerNames).toEqual(['a', 'b', 'tool'])
    // Not while Claude's default is on, and never over the profile's own server.
    expect(addNewMcpServerToDraft(blank, 'tool', config)).toBe(blank)
    expect(addNewMcpServerToDraft(withServers, 'a', config)).toBe(withServers)
  })

  it('sends only the sources of chosen servers, and none for the base’s own names', () => {
    const draft = {
      ...withServers,
      mcpServerNames: ['a', 'repo'],
      mcpServerSources: {
        repo,
        a: { kind: 'workspace' as const, cwd: '/w', name: 'a' },
        off: { kind: 'workspace' as const, cwd: '/w', name: 'off' }
      }
    }
    expect(editorFieldsOf(draft).mcpServerSources).toEqual({ repo })
    expect(editorFieldsOf({ ...draft, mcpServerNames: null })).not.toHaveProperty(
      'mcpServerSources'
    )
    expect(isAgentProfileDraftDirty(withServers, draft)).toBe(true)
  })

  // #120: a copy that no longer matches its source is copied again on save, from that source.
  const db = { kind: 'plugin' as const, cwd: '/w', pluginId: 'fat@m', server: 'db' }

  it('asks to copy one of the profile’s own servers again, and sends that with its source', () => {
    const draft = setMcpServerRecopy(withServers, 'a', db)
    expect(draft.mcpServerRecopy).toEqual(['a'])
    expect(draft.mcpServerSources).toEqual({ a: db })
    expect(editorFieldsOf(draft)).toMatchObject({
      mcpServerNames: ['a', 'b'],
      mcpServerSources: { a: db },
      mcpServerRecopy: ['a']
    })
    expect(isAgentProfileDraftDirty(withServers, draft)).toBe(true)
    // Taken back, the draft is what it was.
    const back = setMcpServerRecopy(draft, 'a', null)
    expect(back).not.toHaveProperty('mcpServerRecopy')
    expect(back).not.toHaveProperty('mcpServerSources')
    expect(isAgentProfileDraftDirty(withServers, back)).toBe(false)
  })

  it('copies again only an own server that stays on, and only while strict', () => {
    expect(setMcpServerRecopy(withServers, 'zzz', db)).toBe(withServers)
    const notStrict = { ...withServers, mcpServerNames: null }
    expect(setMcpServerRecopy(notStrict, 'a', db)).toBe(notStrict)
    // Switched off, the request stays in the draft but is not sent; on again, it is.
    const asked = setMcpServerRecopy(withServers, 'a', db)
    const off = toggleMcpServerInDraft(asked, 'a', false)
    expect(off.mcpServerRecopy).toEqual(['a'])
    expect(editorFieldsOf(off)).not.toHaveProperty('mcpServerRecopy')
    expect(editorFieldsOf(off)).not.toHaveProperty('mcpServerSources')
    expect(editorFieldsOf(toggleMcpServerInDraft(off, 'a', true)).mcpServerRecopy).toEqual(['a'])
  })
})

describe('normalizeAgentProfileDraft and dirty check', () => {
  it('trims, turns empty text into an absent field and drops duplicates', () => {
    const normalized = normalizeAgentProfileDraft({
      ...blank,
      name: '  Mine ',
      group: '   ',
      description: '',
      permissionsNote: ' note ',
      enabledPlugins: ['a@m', 'a@m', 'b@m'],
      mcpServerNames: ['x', 'x']
    })
    expect(normalized.name).toBe('Mine')
    expect('group' in normalized).toBe(false)
    expect('description' in normalized).toBe(false)
    expect(normalized.permissionsNote).toBe('note')
    expect(normalized.enabledPlugins).toEqual(['a@m', 'b@m'])
    expect(normalized.mcpServerNames).toEqual(['x'])
  })

  it('is not dirty for the same content in another order, and dirty for any real change', () => {
    const base = { ...blank, enabledPlugins: ['a@m', 'b@m'], description: 'd' }
    expect(isAgentProfileDraftDirty(base, { ...base, enabledPlugins: ['b@m', 'a@m'] })).toBe(false)
    expect(isAgentProfileDraftDirty(base, { ...base, description: ' d ' })).toBe(false)
    expect(isAgentProfileDraftDirty(base, { ...base, description: 'e' })).toBe(true)
    expect(isAgentProfileDraftDirty(base, { ...base, enabledPlugins: ['a@m'] })).toBe(true)
    expect(isAgentProfileDraftDirty(base, { ...base, enabledPlugins: null })).toBe(true)
    expect(isAgentProfileDraftDirty(base, { ...base, mcpServerNames: [] })).toBe(true)
  })
})

describe('draftBaseState', () => {
  const entries = [{ profile: { id: 'mine' }, digest: 'd1' }]
  it('tells a current, a changed and a vanished base apart', () => {
    expect(draftBaseState({ baseId: 'mine', baseDigest: 'd1' }, entries)).toBe('current')
    expect(draftBaseState({ baseId: 'mine', baseDigest: 'old' }, entries)).toBe('changed')
    expect(draftBaseState({ baseId: 'other', baseDigest: 'd1' }, entries)).toBe('gone')
    expect(draftBaseState({ baseId: null, baseDigest: null }, entries)).toBe('current')
  })
})

describe('draft construction', () => {
  it('starts a new profile with a fresh id and Claude defaults', () => {
    const draft = newAgentProfileDraft('Prüfer', new Set(['pruefer']))
    expect(draft).toMatchObject({
      id: 'pruefer-2',
      name: 'Prüfer',
      enabledPlugins: null,
      mcpServerNames: null
    })
  })

  it('reads a stored profile into a draft that only carries editor fields', () => {
    const draft = draftFromProfile({
      id: 'p',
      name: 'P',
      model: 'opus',
      enabledPlugins: ['a@m'],
      pluginDirs: ['/x'],
      mcpServerNames: ['s']
    })
    expect(draft).toEqual({
      id: 'p',
      name: 'P',
      enabledPlugins: ['a@m'],
      mcpServerNames: ['s'],
      pluginDirs: ['/x'],
      profileMcpServerNames: ['s']
    })
    expect(editorFieldsOf(draft)).not.toHaveProperty('pluginDirs')
  })
})

describe('applyEditorFieldsToProfile', () => {
  const base = {
    id: 'p',
    name: 'Old',
    accountId: 'acc',
    model: 'opus',
    allowedTools: ['Read'],
    mcpServers: { a: { command: 'x', env: { TOKEN: 's3cret' } }, b: { url: 'https://b' } }
  }
  const fields = { name: 'New', enabledPlugins: ['a@m'], mcpServerNames: ['b'] }

  it('keeps every field the editor does not own, picks server configs by name and drops the account link', () => {
    expect(applyEditorFieldsToProfile(base, 'p', fields)).toEqual({
      ok: true,
      profile: {
        id: 'p',
        name: 'New',
        model: 'opus',
        allowedTools: ['Read'],
        enabledPlugins: ['a@m'],
        mcpServers: { b: { url: 'https://b' } }
      }
    })
  })

  it('removes plugin and MCP scope when the fields say Claude default', () => {
    const result = applyEditorFieldsToProfile(base, 'p', {
      name: 'N',
      enabledPlugins: null,
      mcpServerNames: null
    })
    expect(result).toEqual({
      ok: true,
      profile: { id: 'p', name: 'N', model: 'opus', allowedTools: ['Read'] }
    })
  })

  it('takes a config main read for a source, and keeps the profile’s own one on a name clash', () => {
    const result = applyEditorFieldsToProfile(
      base,
      'p',
      { ...fields, mcpServerNames: ['b', 'repo'] },
      {
        b: { ok: true, config: { url: 'https://other' } },
        repo: { ok: true, config: { command: 'repo-server' } }
      }
    )
    expect(result).toMatchObject({
      ok: true,
      profile: { mcpServers: { b: { url: 'https://b' }, repo: { command: 'repo-server' } } }
    })
    expect(
      applyEditorFieldsToProfile(
        null,
        'n',
        { ...fields, mcpServerNames: ['x'] },
        { x: { ok: false, reason: 'invalid_mcp_server' } }
      )
    ).toEqual({ ok: false, reason: 'invalid_mcp_server' })
  })

  it('replaces an own server’s config only when the fields ask to copy it again', () => {
    const recopy = {
      ...fields,
      mcpServerNames: ['a', 'b'],
      mcpServerSources: { a: { kind: 'plugin' as const, cwd: '/w', pluginId: 'p@m', server: 'a' } },
      mcpServerRecopy: ['a']
    }
    expect(
      applyEditorFieldsToProfile(base, 'p', recopy, { a: { ok: true, config: { command: 'new' } } })
    ).toMatchObject({
      ok: true,
      profile: { mcpServers: { a: { command: 'new' }, b: { url: 'https://b' } } }
    })
    // A source that cannot be read (or is not approved) refuses the save; the old copy stays.
    expect(
      applyEditorFieldsToProfile(base, 'p', recopy, {
        a: { ok: false, reason: 'unapproved_mcp_server' }
      })
    ).toEqual({ ok: false, reason: 'unapproved_mcp_server' })
    // A copy asked for without a source is dropped: the own config stays.
    expect(
      applyEditorFieldsToProfile(
        base,
        'p',
        { ...recopy, mcpServerSources: undefined },
        { a: { ok: true, config: { command: 'new' } } }
      )
    ).toMatchObject({ ok: true, profile: { mcpServers: { a: { command: 'x' } } } })
  })

  it('refuses a server name the base profile has no config for', () => {
    expect(applyEditorFieldsToProfile(base, 'p', { ...fields, mcpServerNames: ['zzz'] })).toEqual({
      ok: false,
      reason: 'unknown_mcp_server'
    })
    expect(applyEditorFieldsToProfile(null, 'p', { ...fields, mcpServerNames: ['b'] })).toEqual({
      ok: false,
      reason: 'unknown_mcp_server'
    })
  })

  it('builds a new profile from nothing', () => {
    expect(
      applyEditorFieldsToProfile(null, 'n', {
        name: 'N',
        description: 'd',
        enabledPlugins: [],
        mcpServerNames: []
      })
    ).toEqual({
      ok: true,
      profile: { id: 'n', name: 'N', description: 'd', enabledPlugins: [], mcpServers: {} }
    })
  })
})
