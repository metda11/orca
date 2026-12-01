import { describe, expect, it } from 'vitest'
import {
  createProfileEditorTargetSlot,
  PROFILE_EDITOR_TARGET_TTL_MS
} from './profile-editor-target'

describe('createProfileEditorTargetSlot', () => {
  it('hands an offered profile out once', () => {
    const slot = createProfileEditorTargetSlot(() => 0)
    expect(slot.take()).toEqual({ profileId: null })
    expect(slot.offer('reviewer')).toBe(true)
    expect(slot.take()).toEqual({ profileId: 'reviewer' })
    expect(slot.take()).toEqual({ profileId: null })
  })

  it('keeps only the latest offer', () => {
    const slot = createProfileEditorTargetSlot(() => 0)
    slot.offer('a')
    slot.offer('b')
    expect(slot.take()).toEqual({ profileId: 'b' })
  })

  it('refuses an id that is not a safe profile id and keeps nothing', () => {
    const slot = createProfileEditorTargetSlot(() => 0)
    expect(slot.offer('../etc')).toBe(false)
    expect(slot.offer(42)).toBe(false)
    expect(slot.take()).toEqual({ profileId: null })
  })

  it('drops a target nobody took in time', () => {
    let now = 0
    const slot = createProfileEditorTargetSlot(() => now)
    slot.offer('late')
    now = PROFILE_EDITOR_TARGET_TTL_MS + 1
    expect(slot.take()).toEqual({ profileId: null })
  })
})
