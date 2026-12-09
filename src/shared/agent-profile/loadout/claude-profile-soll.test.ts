import { describe, expect, it } from 'vitest'
import { buildClaudeProfileSoll } from './claude-profile-soll'

const installed = [
  { id: 'a@m', scope: 'user' },
  { id: 'inno-core@synced', scope: 'synced', required: true },
  { id: 'inno-learn@synced', scope: 'synced' }
]

describe('buildClaudeProfileSoll', () => {
  it('expects only required org plugins besides a plugin list (#177, #179)', () => {
    const soll = buildClaudeProfileSoll({ id: 'p', name: 'P', enabledPlugins: ['a@m'] }, installed)
    expect(soll.enabledPlugins).toEqual(['a'])
    expect(soll.orgPlugins).toEqual(['inno-core'])
  })

  it('expects every org plugin without a plugin list', () => {
    const soll = buildClaudeProfileSoll({ id: 'p', name: 'P' }, installed)
    expect(soll.enabledPlugins).toBeNull()
    expect(soll.orgPlugins).toEqual(['inno-core', 'inno-learn'])
  })
})
