import { describe, expect, it } from 'vitest'
import { pickedProfileLaunchArgs, withPickedAgentProfile } from './profile-start-scope'

describe('withPickedAgentProfile', () => {
  it('hands the picked id to the launch that runs inside it', () => {
    const { result, consumed } = withPickedAgentProfile('p', () => pickedProfileLaunchArgs())
    expect(result).toEqual({ agentProfileId: 'p' })
    expect(consumed).toBe(true)
  })

  it('reports a launch that never asked for the profile', () => {
    expect(withPickedAgentProfile('p', () => 'done')).toEqual({ result: 'done', consumed: false })
  })

  it('leaves nothing behind, also when the launch throws', () => {
    withPickedAgentProfile('p', () => undefined)
    expect(pickedProfileLaunchArgs()).toEqual({})
    expect(() =>
      withPickedAgentProfile('p', () => {
        throw new Error('boom')
      })
    ).toThrow('boom')
    expect(pickedProfileLaunchArgs()).toEqual({})
  })
})
