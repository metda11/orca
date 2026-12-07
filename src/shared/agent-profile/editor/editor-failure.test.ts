import { describe, expect, it } from 'vitest'
import { refusalCause } from './editor-failure'

describe('refusalCause', () => {
  it('names a missing runtime method (an Orca without the fork)', () => {
    expect(refusalCause({ kind: 'refused', detail: 'method_not_found' })).toBe('method_missing')
  })

  it('names a refused token', () => {
    expect(refusalCause({ kind: 'refused', detail: 'forbidden' })).toBe('access_denied')
    expect(refusalCause({ kind: 'refused', detail: 'unauthorized' })).toBe('access_denied')
  })

  it('leaves other refusals and other failures to the generic text', () => {
    expect(refusalCause({ kind: 'refused' })).toBeUndefined()
    expect(refusalCause({ kind: 'refused', detail: 'capability_denied' })).toBeUndefined()
    expect(refusalCause({ kind: 'failed', detail: 'method_not_found' })).toBeUndefined()
  })
})
