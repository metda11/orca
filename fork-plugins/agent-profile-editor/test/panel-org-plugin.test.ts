// An org-synced plugin loads unless Claude's own settings switch it off: a profile start leaves it
// to them (#109). The editor's row has to say which of the two it is (#115).
import { afterEach, describe, expect, it } from 'vitest'
import { mockHost, mount, type TestPanel, type TreeSnapshot } from 'orca/testing'
import * as panel from '../src/panel'
import scenarios from '../src/panel.check'

type Node = TreeSnapshot | string

let view: TestPanel | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
})

async function treeOf(scenario: keyof typeof scenarios): Promise<TreeSnapshot> {
  const check = scenarios[scenario]
  view = await mount(panel, {
    host: mockHost(check),
    ...('persisted' in check ? { persisted: check.persisted } : {})
  })
  await view.settled()
  expect(view.errors).toEqual([])
  const tree = view.tree()
  if (tree === null || typeof tree === 'string') {
    throw new Error('the panel drew nothing')
  }
  return tree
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

/** The switch named `label` and the whole plugin row (switch, badges, weight line) around it. */
function pluginRow(tree: TreeSnapshot, label: string) {
  const isSwitch = (node: Node): node is TreeSnapshot =>
    typeof node !== 'string' && node.type === 'Switch' && node.props?.label === label
  const all = nodesOf(tree)
  const line = all.find((node) => node.children?.some(isSwitch))
  const row = line && all.find((node) => node.children?.includes(line))
  const toggle = line?.children?.find(isSwitch)
  if (!row || !toggle) {
    throw new Error(`no plugin row "${label}"`)
  }
  return { toggle, text: textOf(row) }
}

describe('organization plugin row', () => {
  it('shows an org plugin Claude’s own settings switch off as off, without weight', async () => {
    const { toggle, text } = pluginRow(await treeOf('org-off'), 'org')
    expect(toggle.props?.checked).toBe(false)
    expect(toggle.props?.disabled).toBe(true)
    expect(text).toContain('Organization – off in Claude’s settings')
    expect(text).not.toContain('always loads')
    expect(text).not.toContain('measured')
  })

  it('says an org plugin off in Claude’s settings loads only because the profile names it', async () => {
    const { toggle, text } = pluginRow(await treeOf('org-named'), 'org')
    expect(toggle.props?.checked).toBe(true)
    expect(toggle.props?.disabled).toBe(true)
    expect(text).toContain('Organization – off in Claude’s settings, on in this profile')
    expect(text).not.toContain('always loads')
    expect(text).toContain('measured')
  })

  it('keeps an org plugin that is on as loading in every profile, with its weight', async () => {
    const { toggle, text } = pluginRow(await treeOf('measured'), 'org')
    expect(toggle.props?.checked).toBe(true)
    expect(text).toContain('Organization – always loads')
    expect(text).toContain('measured')
  })
})
