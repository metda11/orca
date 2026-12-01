import { describe, expect, it } from 'vitest'
import type { AgentProfilePreflightFinding } from '../agent-profile-preflight'
import { preflightVerdict } from './profile-preflight-answer'

const finding = (severity: 'error' | 'warning', subject: string): AgentProfilePreflightFinding => ({
  code: 'plugin_missing',
  severity,
  message: `${subject} is missing`,
  subject
})

describe('preflightVerdict', () => {
  it('blocks on an error and keeps errors and warnings apart', () => {
    const verdict = preflightVerdict([finding('warning', 'w'), finding('error', 'e')])
    expect(verdict.blocked).toBe(true)
    expect(verdict.errors.map((item) => item.subject)).toEqual(['e'])
    expect(verdict.warnings.map((item) => item.subject)).toEqual(['w'])
  })

  it('leaves Start open with only warnings or nothing found', () => {
    expect(preflightVerdict([finding('warning', 'w')]).blocked).toBe(false)
    expect(preflightVerdict([])).toEqual({ blocked: false, errors: [], warnings: [] })
  })
})
