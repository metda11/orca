// A copied MCP server whose source moved on (plugin update, new synced `~gN` folder, changed
// `.mcp.json`) is marked in the editor, and one press copies it again on save (#120). Main compares
// the configs; the panel only ever sees names and sources and sends a source back.
import { afterEach, describe, expect, it } from 'vitest'
import { mockHost, mount, type TestPanel, type TreeSnapshot } from 'orca/testing'
import type { AgentProfileSaveRequest } from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import * as panel from '../src/panel'
import scenarios from '../src/panel.check'
import type { SaveAnswer } from '../src/protocol'

type Node = TreeSnapshot | string

let view: TestPanel | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
})

const SAVED: SaveAnswer = {
  ok: true,
  result: {
    ok: true,
    profile: { id: 'tools', name: 'Tools', mcpServerNames: ['plugin_fat_db', 'repo', 'notes'] },
    digest: 'digest-tools-2'
  }
}

async function mountStale(
  options: {
    locale?: string
    saves?: AgentProfileSaveRequest[]
    unavailable?: boolean
    /** Every snapshot after the first fails (a catalog call that timed out). */
    laterSnapshotsFail?: boolean
  } = {}
): Promise<TestPanel> {
  const scenario = scenarios['mcp-stale-copy']
  const snapshot = scenario.requests['editor.snapshot']()
  let snapshots = 0
  view = await mount(panel, {
    locale: options.locale ?? 'en-US',
    host: mockHost({
      ...scenario,
      requests: {
        ...scenario.requests,
        'editor.snapshot': () => {
          snapshots += 1
          if (options.laterSnapshotsFail && snapshots > 1) {
            return { ok: false, error: { kind: 'timeout' } }
          }
          return options.unavailable
            ? {
                ...snapshot,
                snapshot: { ...snapshot.snapshot, mcpCopies: { status: 'unavailable' } }
              }
            : snapshot
        },
        'editor.save': (request: AgentProfileSaveRequest) => {
          options.saves?.push(request)
          return SAVED
        }
      }
    })
  })
  await view.settled()
  expect(view.errors).toEqual([])
  return view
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

/** The text of the MCP row (switch, note, copy state) of server `label`. */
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

describe('an MCP copy that no longer matches its source', () => {
  it('is marked with a way to copy it again; a current copy is not', async () => {
    const panelView = await mountStale()
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Copy out of date')
    expect(rowText(panelView, 'repo')).toContain('Copy out of date')
    expect(rowText(panelView, 'notes')).not.toContain('Copy out of date')
    expect(panelView.findAll({ type: 'Button', text: 'Copy again' })).toHaveLength(2)
  })

  it('is copied again on save from the source main named, with no config in the request', async () => {
    const saves: AgentProfileSaveRequest[] = []
    const panelView = await mountStale({ saves })
    const [first] = panelView.findAll({ type: 'Button', text: 'Copy again' })
    await panelView.press(first)
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Copied again on save')
    expect(rowText(panelView, 'repo')).toContain('Copy out of date')
    await panelView.press({ type: 'Button', text: 'Save' })
    expect(saves).toHaveLength(1)
    expect(saves[0].fields).toMatchObject({
      mcpServerNames: ['plugin_fat_db', 'repo', 'notes'],
      mcpServerSources: {
        plugin_fat_db: { kind: 'plugin', cwd: '/work/repo', pluginId: 'fat@m', server: 'db' }
      },
      mcpServerRecopy: ['plugin_fat_db']
    })
    expect(JSON.stringify(saves[0])).not.toContain('"config"')
  })

  it('names the source it was compared with, as matching goes by name only', async () => {
    const panelView = await mountStale()
    expect(rowText(panelView, 'repo')).toContain(
      'Compared by name with the .mcp.json of repo; copying again takes that config'
    )
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Compared by name with plugin fat@m')
    const [first] = panelView.findAll({ type: 'Button', text: 'Copy again' })
    await panelView.press(first)
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Compared by name with plugin fat@m')
    expect(rowText(panelView, 'notes')).not.toContain('Compared by name')
  })

  it('is no longer marked once saved, even when the snapshot after the save fails', async () => {
    const panelView = await mountStale({ laterSnapshotsFail: true })
    const [first] = panelView.findAll({ type: 'Button', text: 'Copy again' })
    await panelView.press(first)
    await panelView.press({ type: 'Button', text: 'Save' })
    await panelView.settled()
    expect(rowText(panelView, 'plugin_fat_db')).not.toContain('Copy out of date')
    expect(rowText(panelView, 'plugin_fat_db')).not.toContain('Copied again on save')
    // The copy that was not taken over is still out of date.
    expect(rowText(panelView, 'repo')).toContain('Copy out of date')
    expect(panelView.findAll({ type: 'Button', text: 'Copy again' })).toHaveLength(1)
  })

  it('can be taken back before saving, leaving nothing to save', async () => {
    const panelView = await mountStale()
    const [first] = panelView.findAll({ type: 'Button', text: 'Copy again' })
    await panelView.press(first)
    await panelView.press({ type: 'Button', text: 'Keep old copy' })
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Copy out of date')
    expect(panelView.find({ type: 'Button', text: 'Save' })?.props.disabled).toBe(true)
  })

  it('reads German in a German UI', async () => {
    const panelView = await mountStale({ locale: 'de-DE' })
    expect(rowText(panelView, 'repo')).toContain('Kopie veraltet')
    expect(rowText(panelView, 'repo')).toContain('Per Name verglichen mit der .mcp.json von repo')
    const [first] = panelView.findAll({ type: 'Button', text: 'Neu kopieren' })
    await panelView.press(first)
    expect(rowText(panelView, 'plugin_fat_db')).toContain('Wird beim Speichern neu kopiert')
    expect(panelView.findAll({ type: 'Button', text: 'Alte Kopie behalten' })).toHaveLength(1)
  })

  it('is not marked when main could not compare (older Orca, failed check)', async () => {
    const panelView = await mountStale({ unavailable: true })
    expect(rowText(panelView, 'plugin_fat_db')).not.toContain('Copy out of date')
    expect(panelView.findAll({ type: 'Button', text: 'Copy again' })).toEqual([])
  })
})
