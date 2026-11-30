import { describe, expect, it } from 'vitest'
import { createLatestGate } from '../../../../../fork-plugins/agent-profile-editor/src/latest-gate'

describe('createLatestGate', () => {
  it('discards an older answer that arrives after a newer one was requested', async () => {
    const gate = createLatestGate()
    const applied: string[] = []
    const request = async (label: string, delayMs: number): Promise<void> => {
      const isLatest = gate.begin()
      await new Promise((resolve) => setTimeout(resolve, delayMs))
      if (isLatest()) {
        applied.push(label)
      }
    }
    await Promise.all([request('old', 30), request('new', 5)])
    expect(applied).toEqual(['new'])
  })

  it('lets a lone request apply', async () => {
    const isLatest = createLatestGate().begin()
    expect(isLatest()).toBe(true)
  })
})
