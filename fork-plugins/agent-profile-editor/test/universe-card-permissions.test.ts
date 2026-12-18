// Without `permissionMode` a start takes Orca's own permission (Full access adds
// --dangerously-skip-permissions); an explicit `default` asks (#84). The card keeps them apart (#146).
import { afterEach, describe, expect, it } from 'vitest'
import { mockHost, mount, type TestPanel, type TreeSnapshot } from 'orca/testing'
import * as panel from '../src/universe-panel'
import scenarios from '../src/universe-panel.check'

type Node = TreeSnapshot | string

let view: TestPanel | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
})

function nodesOf(node: Node): TreeSnapshot[] {
  if (typeof node === 'string') {
    return []
  }
  return [node, ...(node.children ?? []).flatMap(nodesOf)]
}

// The card's KeyValue pairs after a click on the profile's table row.
async function cardPairs(profileId: string, locale: string): Promise<Record<string, string>> {
  view = await mount(panel, { host: mockHost(scenarios.mixed), locale })
  await view.settled()
  await view.activateRow({ type: 'Table' }, profileId)
  expect(view.errors).toEqual([])
  const tree = view.tree()
  if (tree === null || typeof tree === 'string') {
    throw new Error('the panel drew nothing')
  }
  const items = nodesOf(tree)
    .filter((node) => node.type === 'KeyValue')
    .flatMap((node) => (node.props?.items as { label: string; value: string }[]) ?? [])
  return Object.fromEntries(items.map((item) => [item.label, item.value]))
}

describe('universe card permissions', () => {
  it('shows a profile without a mode as Orca’s setting', async () => {
    expect((await cardPairs('dev-lean', 'en-US')).Permissions).toBe('Orca’s setting')
    await view?.unmount()
    expect((await cardPairs('dev-lean', 'de-DE')).Berechtigungen).toBe('Orca-Einstellung')
  })

  it('keeps an explicit default mode as default', async () => {
    expect((await cardPairs('reviewer', 'en-US')).Permissions).toBe('default')
    await view?.unmount()
    expect((await cardPairs('reviewer', 'de-DE')).Berechtigungen).toBe('default')
  })
})
