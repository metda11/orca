// The universe card sits in the same sidebar as the editor, which can be 320 px wide. Its weight
// numbers went through KeyValue, whose value column broke a number one digit per line in the
// editor (#82). Node draws no pixels, so these tests pin the structure that keeps each number on one
// line (#103): the label in a box that may shrink and wrap, the number in a box that never shrinks.
import { afterEach, describe, expect, it } from 'vitest'
import { mockHost, mount, type TestPanel, type TreeSnapshot } from 'orca/testing'
import * as panel from '../src/universe-panel'
import scenarios from '../src/universe-panel.check'

type Node = TreeSnapshot | string

const WEIGHT_LABELS = ['Weight', 'Measured (plugins)', 'Estimated (MCP)']

let view: TestPanel | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
})

// Opens the card of one profile the way a click on its table row does.
async function cardTree(
  scenario: keyof typeof scenarios,
  profileId: string
): Promise<TreeSnapshot> {
  view = await mount(panel, { host: mockHost(scenarios[scenario]) })
  await view.settled()
  await view.activateRow({ type: 'Table' }, profileId)
  expect(view.errors).toEqual([])
  expect(view.find({ text: 'Back to the map' })).not.toBeNull()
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

const isBox = (node: Node | undefined): node is TreeSnapshot =>
  node !== undefined && typeof node !== 'string' && node.type === 'Box'

// The weight line of one label: a row of two boxes, the label in the first, the number in the second.
function weightLine(
  tree: TreeSnapshot,
  label: string
): { label: TreeSnapshot; value: TreeSnapshot } {
  const line = nodesOf(tree).find((node) => {
    const [first, second] = node.children ?? []
    return (
      isBox(node) &&
      node.props?.direction === 'row' &&
      node.children?.length === 2 &&
      isBox(first) &&
      isBox(second) &&
      textOf(first) === label
    )
  })
  if (!line) {
    throw new Error(`no weight line "${label}"`)
  }
  const [first, second] = line.children as [TreeSnapshot, TreeSnapshot]
  return { label: first, value: second }
}

describe('universe card in a narrow sidebar', () => {
  it('keeps weight, measured and estimated out of a KeyValue', async () => {
    const tree = await cardTree('mixed', 'dev-full')
    const weightPairs = nodesOf(tree)
      .filter((node) => node.type === 'KeyValue')
      .flatMap((node) => (node.props?.items as { label: string }[] | undefined) ?? [])
      .filter((item) => WEIGHT_LABELS.includes(item.label))
    expect(weightPairs).toEqual([])
  })

  it('puts every weight number in a box that never shrinks', async () => {
    const tree = await cardTree('mixed', 'dev-full')
    for (const label of WEIGHT_LABELS) {
      const line = weightLine(tree, label)
      expect(line.label.props?.shrink).toBe(true)
      expect(line.value.props?.shrink).toBe(false)
      expect(textOf(line.value)).toMatch(/^\d[\d,]*$/)
    }
  })

  it('keeps "at least" with its number while weights are still measured', async () => {
    const tree = await cardTree('measuring', 'dev-full')
    for (const label of ['Weight', 'Measured (plugins)']) {
      const line = weightLine(tree, label)
      expect(line.value.props?.shrink).toBe(false)
      expect(textOf(line.value)).toMatch(/^at least \d[\d,]*$/)
    }
  })

  it('shows an unknown weight on one line too', async () => {
    const tree = await cardTree('weights-unavailable', 'dev-full')
    const line = weightLine(tree, 'Weight')
    expect(line.value.props?.shrink).toBe(false)
    expect(textOf(line.value)).toBe('weight unknown')
  })
})
