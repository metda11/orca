// The strict MCP scope as the panel wires it (#125): a workspace or plugin switch records the source
// main copies the config from on save, and the form for a new server lets only a checked config with
// `${VAR}` references into the persisted draft. The shared tests cover the pure functions with a fixed
// source; these go through toggleMcp and the form, so a switch that drops its source fails here.
import { afterEach, describe, expect, it } from 'vitest'
import { mockHost, mount, type TestElement, type TestPanel, type TreeSnapshot } from 'orca/testing'
import * as panel from '../src/panel'
import scenarios from '../src/panel.check'
import type { StoredDraft } from '../src/panel-state'

type Node = TreeSnapshot | string

let view: TestPanel | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
})

const WORKSPACE_REPO = { kind: 'workspace', cwd: '/work/repo', name: 'repo' }
const PLUGIN_FAT_DB = { kind: 'plugin', cwd: '/work/repo', pluginId: 'fat@m', server: 'db' }

/** `lean-dev` in the focused workspace `/work/repo`: `repo` approved there, `scratch` not (#126). */
async function mountStrict(): Promise<TestPanel> {
  view = await mount(panel, { locale: 'en-US', host: mockHost(scenarios.measured) })
  await view.settled()
  expect(view.errors).toEqual([])
  await view.toggle({ type: 'Switch', label: 'Load only profile servers' })
  return view
}

/** The draft as the panel persisted it, so a closed panel would reopen with it. */
function persistedDraft(panelView: TestPanel): StoredDraft['draft'] {
  const stored = panelView.persisted.plugin.draft as StoredDraft | null | undefined
  if (!stored) {
    throw new Error('no draft persisted')
  }
  return stored.draft
}

function nodesOf(node: Node): TreeSnapshot[] {
  if (typeof node === 'string') {
    return []
  }
  return [node, ...(node.children ?? []).flatMap(nodesOf)]
}

function textOf(node: Node): string {
  return typeof node === 'string' ? node : (node.children ?? []).map(textOf).join('')
}

/** The text of the MCP row (switch and note under it) of server `label`. */
function rowText(panelView: TestPanel, label: string): string {
  const tree = panelView.tree()
  if (tree === null || typeof tree === 'string') {
    throw new Error('the panel drew nothing')
  }
  const row = nodesOf(tree).find((node) =>
    node.children?.some(
      (child) =>
        typeof child !== 'string' && child.type === 'Switch' && child.props?.label === label
    )
  )
  if (!row) {
    throw new Error(`no row "${label}"`)
  }
  return textOf(row)
}

describe('MCP switches in the strict scope', () => {
  it('record the workspace and the plugin source of a switched-on server in the persisted draft', async () => {
    const panelView = await mountStrict()
    await panelView.toggle({ type: 'Switch', label: 'repo' })
    await panelView.toggle({ type: 'Switch', label: 'plugin_fat_db' })
    expect(panelView.errors).toEqual([])
    const draft = persistedDraft(panelView)
    expect(draft.mcpServerNames).toEqual(['repo', 'plugin_fat_db'])
    expect(draft.mcpServerSources).toEqual({ repo: WORKSPACE_REPO, plugin_fat_db: PLUGIN_FAT_DB })
    // A pick is no copy of the profile's own, so switching it on asks for no copy again (#120).
    expect(draft.mcpServerRecopy).toBeUndefined()
  })

  it('drops the source again when the server is switched off', async () => {
    const panelView = await mountStrict()
    await panelView.toggle({ type: 'Switch', label: 'repo' })
    await panelView.toggle({ type: 'Switch', label: 'plugin_fat_db' })
    await panelView.toggle({ type: 'Switch', label: 'repo' })
    const draft = persistedDraft(panelView)
    expect(draft.mcpServerNames).toEqual(['plugin_fat_db'])
    expect(draft.mcpServerSources).toEqual({ plugin_fat_db: PLUGIN_FAT_DB })
  })

  it('locks the switch of a workspace server not approved in Claude for the folder (#126)', async () => {
    const panelView = await mountStrict()
    expect(panelView.find({ type: 'Switch', label: 'scratch' })?.disabled).toBe(true)
    expect(rowText(panelView, 'scratch')).toContain('not approved in Claude for this folder')
  })

  it("keeps an own server's copy asked for, and its source, when switched off and on (#120)", async () => {
    // `tools` is strict already; main found the copies of `plugin_fat_db` and `repo` out of date.
    const panelView = await mount(panel, {
      locale: 'en-US',
      host: mockHost(scenarios['mcp-stale-copy'])
    })
    view = panelView
    await panelView.settled()
    expect(panelView.errors).toEqual([])
    const [fatDbCopy] = panelView.findAll({ type: 'Button', text: 'Copy again' })
    await panelView.press(fatDbCopy)
    await panelView.toggle({ type: 'Switch', label: 'plugin_fat_db' })
    // Off, the copy happens on no save: still marked out of date, nothing to press on that row.
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Copy out of date')
    expect(panelView.findAll({ type: 'Button', text: 'Copy again' })).toHaveLength(1)
    await panelView.toggle({ type: 'Switch', label: 'plugin_fat_db' })
    expect(panelView.errors).toEqual([])
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Copied again on save')
    const draft = persistedDraft(panelView)
    expect(draft.mcpServerNames).toContain('plugin_fat_db')
    expect(draft.mcpServerRecopy).toEqual(['plugin_fat_db'])
    expect(draft.mcpServerSources).toEqual({ plugin_fat_db: PLUGIN_FAT_DB })
  })
})

describe('the form for a new MCP server', () => {
  const PASTED_TOKEN = 'ghp_pastedTokenNotForTheDraft'
  const FORM = {
    command: { type: 'Input', label: 'Command' },
    args: { type: 'Textarea', label: 'Arguments, one per line' },
    env: { type: 'Textarea', label: 'Environment, one NAME=${VARIABLE} per line' },
    submit: { type: 'Button', text: 'Add' }
  } as const

  /** The form's name field; the profile's own name field above carries the same label. */
  function nameField(panelView: TestPanel): TestElement {
    const field = panelView
      .findAll({ type: 'Input', label: 'Name' })
      .find((input) => input.props.placeholder === 'github')
    if (!field) {
      throw new Error('the form has no name field')
    }
    return field
  }

  async function fillStdioForm(panelView: TestPanel, env: string): Promise<void> {
    await panelView.press({ type: 'Button', text: 'Add server' })
    await panelView.type(nameField(panelView), 'github')
    await panelView.type(FORM.command, 'npx')
    await panelView.type(
      FORM.args,
      '-y\n@modelcontextprotocol/server-github\n--api-key=${GITHUB_TOKEN}'
    )
    await panelView.type(FORM.env, env)
  }

  it('keeps a written-out secret out of the draft and out of everything persisted', async () => {
    const panelView = await mountStrict()
    await fillStdioForm(panelView, `GITHUB_TOKEN=${PASTED_TOKEN}`)
    expect(panelView.valueOf(nameField(panelView))).toBe('github')
    expect(panelView.find(FORM.submit)?.disabled).toBe(true)
    expect(panelView.persisted.plugin).not.toHaveProperty('mcpServerForm')
    expect(persistedDraft(panelView).mcpServerSources ?? {}).toEqual({})
    expect(JSON.stringify(panelView.persisted)).not.toContain(PASTED_TOKEN)
  })

  it('adds only the checked server with ${VAR} references to the draft, then closes', async () => {
    const panelView = await mountStrict()
    await panelView.toggle({ type: 'Switch', label: 'repo' })
    await fillStdioForm(panelView, `GITHUB_TOKEN=${PASTED_TOKEN}`)
    await panelView.type(FORM.env, 'GITHUB_TOKEN=${GITHUB_TOKEN}', { replace: true })
    // Nothing typed enters the draft before "Add": the form atom is not persisted.
    expect(panelView.persisted.plugin).not.toHaveProperty('mcpServerForm')
    expect(persistedDraft(panelView).mcpServerNames).toEqual(['repo'])
    await panelView.press(FORM.submit)
    expect(panelView.errors).toEqual([])
    const draft = persistedDraft(panelView)
    expect(draft.mcpServerNames).toEqual(['repo', 'github'])
    expect(draft.mcpServerSources).toEqual({
      repo: WORKSPACE_REPO,
      github: {
        kind: 'new',
        config: {
          type: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-github', '--api-key=${GITHUB_TOKEN}'],
          env: { GITHUB_TOKEN: '${GITHUB_TOKEN}' }
        }
      }
    })
    expect(Object.keys(panelView.persisted.plugin)).toEqual(['draft'])
    expect(JSON.stringify(panelView.persisted)).not.toContain(PASTED_TOKEN)
    expect(panelView.find({ type: 'Heading', text: 'New MCP server' })).toBeNull()
    expect(rowText(panelView, 'github')).toContain('new, not saved yet')
  })
})
