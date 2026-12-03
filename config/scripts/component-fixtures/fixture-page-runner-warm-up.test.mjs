import { afterEach, expect, it, vi } from 'vitest'
import { createFixturePageRunner } from './fixture-page-runner.mjs'

const MINUTE = 60_000
// One warm-up attempt: 240 s page load plus 60 s for the fixture host.
const ATTEMPT_MS = 5 * MINUTE

// Why setImmediate: a regression that retries forever then hits the test timeout instead of spinning microtasks.
async function timeoutError(message) {
  await new Promise((resolve) => setImmediate(resolve))
  return Object.assign(new Error(message), { name: 'TimeoutError' })
}

// A runner on a fake browser whose single page runs the given goto and host-wait fakes.
function createRunner({ goto, waitForFunction }) {
  const page = { on: () => {}, goto, waitForFunction }
  const browser = { newContext: async () => ({ newPage: async () => page }) }
  return createFixturePageRunner('http://127.0.0.1:1', Promise.resolve(browser))
}

afterEach(() => {
  vi.useRealTimers()
})

it('retries page-load timeouts while a whole attempt still fits before readyBy', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const readyBy = Date.now() + 20 * MINUTE
  const runner = createRunner({
    goto: async () => {
      vi.setSystemTime(Date.now() + 4 * MINUTE)
      throw await timeoutError('page.goto: Timeout 240000ms exceeded.')
    },
    waitForFunction: async () => {}
  })

  await expect(runner.warmUp(readyBy)).rejects.toThrow('page.goto: Timeout')
  expect(Date.now()).toBeLessThanOrEqual(readyBy)
  expect(Date.now()).toBeGreaterThan(readyBy - ATTEMPT_MS)
})

it('fails at once when the page loads but its fixture host never starts', async () => {
  const runner = createRunner({
    goto: async () => {},
    waitForFunction: async () => {
      throw await timeoutError('page.waitForFunction: Timeout 60000ms exceeded.')
    }
  })

  await expect(runner.warmUp(Date.now() + 60 * MINUTE)).rejects.toThrow(
    'page.waitForFunction: Timeout'
  )
})
