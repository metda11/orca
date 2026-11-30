import { describe, expect, it } from 'vitest'
import { isSafeAgentProfileId } from '../claude-profile-files'
import { copyAgentProfileForEditing, freshAgentProfileId } from './agent-profile-copy'

describe('freshAgentProfileId', () => {
  it('always passes the id check, also for umlauts, long names and symbols only', () => {
    for (const base of ['Prüfer für Änderungen', 'x'.repeat(70), '!!! ???', '', '日本語']) {
      for (const suffix of [undefined, 'copy']) {
        expect(isSafeAgentProfileId(freshAgentProfileId(base, new Set(), suffix))).toBe(true)
      }
    }
    expect(freshAgentProfileId('Prüfer für Änderungen', new Set())).toBe('pruefer-fuer-aenderungen')
  })

  it('numbers the suffix past every taken id, hidden and central ones included', () => {
    const taken = new Set(['lean-copy', 'lean', 'lean-copy-2'])
    expect(freshAgentProfileId('lean', taken, 'copy')).toBe('lean-copy-3')
    expect(freshAgentProfileId('lean', new Set(['lean']))).toBe('lean-2')
    expect(freshAgentProfileId('lean', new Set(['lean-copy']), 'copy')).toBe('lean-copy-2')
  })

  it('keeps an already safe id as it is and stays within 64 characters with the suffix', () => {
    expect(freshAgentProfileId('Review_Fast', new Set())).toBe('Review_Fast')
    const long = 'a'.repeat(64)
    const id = freshAgentProfileId(long, new Set([`${'a'.repeat(59)}-copy`]), 'copy')
    expect(id).toBe(`${'a'.repeat(57)}-copy-2`)
    expect(id).toHaveLength(64)
  })
})

describe('copyAgentProfileForEditing', () => {
  it('names the copy, drops the account link and shares no references with the source', () => {
    const source = {
      id: 'review',
      name: 'Review',
      accountId: 'acc-1',
      enabledPlugins: ['a@m'],
      model: 'opus'
    }
    const copy = copyAgentProfileForEditing(source, new Set(['review']))
    expect(copy).toEqual({
      id: 'review-copy',
      name: 'Review (copy)',
      enabledPlugins: ['a@m'],
      model: 'opus'
    })
    copy.enabledPlugins?.push('b@m')
    expect(source.enabledPlugins).toEqual(['a@m'])
    expect(source.accountId).toBe('acc-1')
  })
})
