// The universe card words a refused start in Orca's UI language (#104). It reads the language from
// `env.locale` (universe-messages.ts), not from the frame like the solar system
// (start-failure-text.test.ts), so the card is mounted here in each language and Start is pressed.
import { afterEach, describe, expect, it } from 'vitest'
import { mockHost, mount, type TestPanel } from 'orca/testing'
import type { UniverseStartAnswer } from '../../../src/shared/agent-profile/universe/universe-answers'
import * as panel from '../src/universe-panel'
import scenarios from '../src/universe-panel.check'

let view: TestPanel | null = null

afterEach(async () => {
  await view?.unmount()
  view = null
})

// What main sends today for a profile of another agent, with its English words.
const AGENT_UNSUPPORTED: UniverseStartAnswer = {
  ok: false,
  code: 'agent_unsupported',
  message: 'Agent profiles only apply to Claude.'
}

/** Opens a profile's card in this UI language, presses Start and returns what the danger callout says. */
async function refusedStartText(locale: string, answer: UniverseStartAnswer): Promise<string> {
  const scenario = scenarios.mixed
  view = await mount(panel, {
    locale,
    host: mockHost({
      ...scenario,
      requests: { ...scenario.requests, 'universe.start': () => answer }
    })
  })
  await view.settled()
  await view.activateRow({ type: 'Table' }, 'dev-lean')
  await view.press({ type: 'Button', text: /^(In repo starten|Start in repo)$/ })
  expect(view.errors).toEqual([])
  const callouts = view.findAll({ type: 'Callout' }).filter((el) => el.props.tone === 'danger')
  expect(callouts).toHaveLength(1)
  return callouts[0].text
}

describe('a refused start on the universe card', () => {
  it("reads German in a German UI, not main's English message", async () => {
    const text = await refusedStartText('de-DE', AGENT_UNSUPPORTED)
    expect(text).toContain('Profile gelten nur für Claude.')
    expect(text).not.toContain(AGENT_UNSUPPORTED.message)
  })

  it('reads English in an English UI', async () => {
    const text = await refusedStartText('en-US', AGENT_UNSUPPORTED)
    expect(text).toContain('Profiles only apply to Claude.')
    expect(text).not.toContain(AGENT_UNSUPPORTED.message)
  })

  it('words a failed launch without Orca error text in the UI language alone', async () => {
    const text = await refusedStartText('de-DE', { ok: false, code: 'launch_failed', message: '' })
    expect(text).toContain('Der Start ist fehlgeschlagen.')
    expect(text).not.toContain('fehlgeschlagen:')
  })
})
