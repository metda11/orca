import { describe, expect, it } from 'vitest'
import { formatWeightTokens, shouldPollWeights } from './automation-profile-weight'

describe('shouldPollWeights', () => {
  it('does not poll without a weight or without pending plugins', () => {
    expect(shouldPollWeights(null, ['a'])).toBe(false)
    expect(shouldPollWeights({ pending: [] }, ['a'])).toBe(false)
  })

  it('polls while a pending plugin of the profile is queued on the host', () => {
    expect(shouldPollWeights({ pending: ['a@m'] }, ['a@m', 'b@m'])).toBe(true)
  })

  it('stops when the host no longer queues the profile plugins (failed or other plugins only)', () => {
    expect(shouldPollWeights({ pending: ['a@m'] }, [])).toBe(false)
    expect(shouldPollWeights({ pending: ['a@m'] }, ['b@m'])).toBe(false)
  })
})

describe('formatWeightTokens', () => {
  it('groups thousands in the active UI language (English by default)', () => {
    expect(formatWeightTokens(12345)).toBe('12,345')
  })

  it('groups thousands by the given UI locale, like the editor and map panels (#111)', () => {
    expect(formatWeightTokens(24637, 'de')).toBe('24.637')
    expect(formatWeightTokens(24637, 'en')).toBe('24,637')
  })

  it('shows whole tokens', () => {
    expect(formatWeightTokens(1234.6, 'en')).toBe('1,235')
  })
})
