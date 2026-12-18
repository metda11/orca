import { beforeEach, describe, expect, it, vi } from 'vitest'

const trust = vi.hoisted(() => ({ trusted: false }))
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }))
vi.mock('../ui', () => ({ isFullTrustUIRenderer: () => trust.trusted }))

import { answerOfferProfileEditorTarget } from './profile-editor-target-ipc'

const sender = {
  id: 7,
  isDestroyed: () => false,
  getType: () => 'window' as const,
  getURL: () => 'https://attacker.example/'
}

function deps(accept = true) {
  return {
    offer: vi.fn(() => accept),
    pluginKeys: () => ['local.agent-profile-editor', 'acme.other', 'acme.my-agent-profile-editor'],
    post: vi.fn()
  }
}

describe('answerOfferProfileEditorTarget', () => {
  beforeEach(() => {
    trust.trusted = false
  })

  it('refuses a renderer that is not the Orca UI and keeps nothing', () => {
    const d = deps()
    expect(() => answerOfferProfileEditorTarget(sender, 'p', d)).toThrow(
      'Access denied: unauthorized sender'
    )
    expect(d.offer).not.toHaveBeenCalled()
  })

  it('keeps the target and nudges only the editor plugin panels', () => {
    trust.trusted = true
    const d = deps()
    expect(answerOfferProfileEditorTarget(sender, 'reviewer', d)).toBe(true)
    expect(d.offer).toHaveBeenCalledWith('reviewer')
    expect(d.post).toHaveBeenCalledTimes(1)
    expect(d.post).toHaveBeenCalledWith('local.agent-profile-editor', 'editor.focusProfile', {
      profileId: 'reviewer'
    })
  })

  it('nudges nobody when the id is refused', () => {
    trust.trusted = true
    const d = deps(false)
    expect(answerOfferProfileEditorTarget(sender, '../x', d)).toBe(false)
    expect(d.post).not.toHaveBeenCalled()
  })
})
