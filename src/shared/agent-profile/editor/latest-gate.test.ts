import { describe, expect, it } from 'vitest'
import { createLatestGate } from './latest-gate'

describe('createLatestGate', () => {
  it('discards an older answer that arrives after a newer one was requested', async () => {
    const gate = createLatestGate()
    const applied: string[] = []
    const request = (label: string): { answer: () => Promise<void> } => {
      const isLatest = gate.begin()
      let release: () => void = () => undefined
      const reply = new Promise<void>((resolve) => {
        release = resolve
      })
      const done = reply.then(() => {
        if (isLatest()) {
          applied.push(label)
        }
      })
      return {
        answer: () => {
          release()
          return done
        }
      }
    }
    const old = request('old')
    const fresh = request('new')
    // The newer request answers first, then the older one limps in.
    await fresh.answer()
    await old.answer()
    expect(applied).toEqual(['new'])
  })

  it('lets a lone request apply', () => {
    expect(createLatestGate().begin()()).toBe(true)
  })

  it('is busy until the newest ticket settles, and an older ticket settling does not free it', () => {
    const gate = createLatestGate()
    expect(gate.busy()).toBe(false)
    const old = gate.begin()
    const fresh = gate.begin()
    old.settle()
    expect(gate.busy()).toBe(true)
    fresh.settle()
    expect(gate.busy()).toBe(false)
  })

  it('supersedes an open request with a ticket that settles at once', () => {
    const gate = createLatestGate()
    const poll = gate.begin()
    gate.begin().settle()
    expect(poll()).toBe(false)
    expect(gate.busy()).toBe(false)
  })
})
