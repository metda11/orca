// `orca plugin check` and `orca plugin shot --scenario` mount the real worker beside a scenario, so a
// request the scenario does not stub reaches the running Orca and can use up its state (#141).
import { afterEach, describe, expect, it } from 'vitest'
import { mockHost, mount, type TestPanel } from 'orca/testing'
import * as editorPanel from '../src/panel'
import editorScenarios from '../src/panel.check'
import * as universePanel from '../src/universe-panel'
import universeScenarios from '../src/universe-panel.check'

type Scenario = { requests?: Record<string, unknown>; persisted?: unknown }

let view: TestPanel | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
})

async function unstubbedRequests(
  panel: typeof editorPanel | typeof universePanel,
  check: Scenario
): Promise<string[]> {
  const host = mockHost(check as Parameters<typeof mockHost>[0])
  view = await mount(panel, {
    host,
    ...(check.persisted ? { persisted: check.persisted as never } : {})
  })
  await view.settled()
  const stubbed = new Set(Object.keys(check.requests ?? {}))
  return host
    .callsOf('plugin.request')
    .map((params) => String((params as { name?: unknown }).name))
    .filter((name) => !stubbed.has(name))
}

describe('check scenarios stub every request a panel sends without an act', () => {
  for (const [name, check] of Object.entries(editorScenarios)) {
    it(`editor: ${name}`, async () => {
      expect(await unstubbedRequests(editorPanel, check as Scenario)).toEqual([])
    })
  }
  for (const [name, check] of Object.entries(universeScenarios)) {
    it(`universe: ${name}`, async () => {
      expect(await unstubbedRequests(universePanel, check as Scenario)).toEqual([])
    })
  }
})
