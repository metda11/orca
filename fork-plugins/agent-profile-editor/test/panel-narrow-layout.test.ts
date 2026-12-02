// The editor panel lives in a sidebar that can be 320 px wide. Node draws no pixels, so these tests
// pin the structure that keeps rows inside that width (#107): a Row lays its children side by side
// and, without `wrap`, pushes them past the edge (overlap, horizontal scrollbar) instead of breaking.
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

// The scenario `orca plugin shot --scenario measured` draws: a custom plugin selection with a plugin
// MCP server (org:wiki) and a workspace one (repo).
async function measuredTree(): Promise<TreeSnapshot> {
  view = await mount(panel, { host: mockHost(scenarios.measured) })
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

const isSwitch = (node: Node, label: string): boolean =>
  typeof node !== 'string' && node.type === 'Switch' && node.props?.label === label

// The node whose direct children include the switch with this label.
function parentOfSwitch(tree: TreeSnapshot, label: string): TreeSnapshot {
  const parent = nodesOf(tree).find((node) =>
    node.children?.some((child) => isSwitch(child, label))
  )
  if (!parent) {
    throw new Error(`no switch "${label}"`)
  }
  return parent
}

describe('editor panel in a narrow sidebar', () => {
  it('puts an MCP server note under its switch, not beside it', async () => {
    const tree = await measuredTree()
    for (const [server, note] of [
      ['org:wiki', 'from a plugin'],
      ['repo', 'from the workspace']
    ]) {
      const row = parentOfSwitch(tree, server)
      expect(row.type).toBe('Stack')
      const children = row.children ?? []
      const at = children.findIndex((child) => isSwitch(child, server))
      expect(textOf(children[at + 1])).toContain(note)
    }
  })

  it('lets every row with a switch beside other content wrap', async () => {
    const tree = await measuredTree()
    const crowded = nodesOf(tree).filter(
      (node) =>
        node.type === 'Row' &&
        (node.children?.length ?? 0) > 1 &&
        node.children?.some((child) => typeof child !== 'string' && child.type === 'Switch')
    )
    // At least lean, fat, docs and org: the switch with its badges.
    expect(crowded.length).toBeGreaterThanOrEqual(4)
    expect(crowded.filter((row) => row.props?.wrap !== true)).toEqual([])
  })

  it('lets the plugin mode badge and "Back to Claude default" wrap', async () => {
    const tree = await measuredTree()
    const row = nodesOf(tree).find(
      (node) =>
        node.type === 'Row' &&
        node.children?.some((child) => textOf(child) === 'Back to Claude default')
    )
    expect(row?.props?.wrap).toBe(true)
  })
})
