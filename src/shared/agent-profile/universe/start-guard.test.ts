import { describe, expect, it } from 'vitest'
import { createStartGuard } from './start-guard'

describe('createStartGuard', () => {
  it('allows one start at a time', () => {
    const guard = createStartGuard()
    const first = guard.begin()
    expect(first).not.toBeNull()
    expect(guard.begin()).toBeNull()
    first?.finish()
    expect(guard.begin()).not.toBeNull()
  })

  it('keeps a ticket current while the workspace stays the same', () => {
    const guard = createStartGuard()
    const ticket = guard.begin()
    expect(ticket?.isCurrent()).toBe(true)
  })

  it('drops the answer of a start from the old workspace', () => {
    const guard = createStartGuard()
    const ticket = guard.begin()
    guard.reset()
    expect(ticket?.isCurrent()).toBe(false)
  })

  it('frees the slot on a workspace change while the old start still runs', () => {
    const guard = createStartGuard()
    const old = guard.begin()
    guard.reset()
    const next = guard.begin()
    expect(next).not.toBeNull()
    // The old request ending late must not free the new workspace's running start.
    old?.finish()
    expect(guard.begin()).toBeNull()
    expect(next?.isCurrent()).toBe(true)
  })
})
