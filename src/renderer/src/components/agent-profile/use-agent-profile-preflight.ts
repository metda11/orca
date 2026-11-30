import { useEffect, useState } from 'react'
import { PREFLIGHT_WAIT_MS } from '../../../../shared/agent-profile/agent-profile-start-rule'
import {
  checkAgentProfileForStart,
  type AgentProfileStartCheck
} from '@/lib/agent-session/launch/profile/agent-profile-preflight-check'

export type AgentProfilePreflightState = {
  status: 'checking' | 'done' | 'unchecked'
  check?: AgentProfileStartCheck
  /** How long the chosen profile has waited; the start opens once it reaches the limit. */
  elapsedMs: number
}

/**
 * Checks the chosen profile each time the choice changes. An answer for an earlier choice is dropped,
 * so a slow check never describes the profile now on screen.
 */
export function useAgentProfilePreflight(
  profileId: string | null,
  cwd: string | null
): AgentProfilePreflightState | undefined {
  const [answer, setAnswer] = useState<{ id: string; check: AgentProfileStartCheck } | null>(null)
  const [waitedFor, setWaitedFor] = useState<string | null>(null)

  useEffect(() => {
    if (profileId === null) {
      return
    }
    let cancelled = false
    void checkAgentProfileForStart({ profileId, ...(cwd ? { cwd } : {}) }).then((check) => {
      if (!cancelled) {
        setAnswer({ id: profileId, check })
      }
    })
    const timer = setTimeout(() => {
      if (!cancelled) {
        setWaitedFor(profileId)
      }
    }, PREFLIGHT_WAIT_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [profileId, cwd])

  if (profileId === null) {
    return undefined
  }
  if (answer?.id === profileId) {
    return {
      status: answer.check.checked ? 'done' : 'unchecked',
      check: answer.check,
      elapsedMs: PREFLIGHT_WAIT_MS
    }
  }
  return { status: 'checking', elapsedMs: waitedFor === profileId ? PREFLIGHT_WAIT_MS : 0 }
}
