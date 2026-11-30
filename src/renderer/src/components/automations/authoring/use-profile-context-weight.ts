import { useCallback, useEffect, useMemo, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { ClaudePluginInventory } from '../../../../../shared/claude-plugins/claude-plugin-inventory'
import type { ClaudeAgentProfile } from '../../../../../shared/agent-profile/agent-profile-types'
import {
  weighProfileContext,
  type ProfileContextWeight
} from '../../../../../shared/agent-profile/profile-context-weight'
import { PROFILE_WEIGHT_POLL_MS, shouldPollWeights } from './automation-profile-weight'

/** Shape of the `claudePlugins.weights` result. */
export type PluginWeightsReading = {
  inventory: ClaudePluginInventory
  measurements: Record<string, number>
  pending: string[]
  failed: string[]
}

/**
 * One read of the plugin weights for any number of profiles. It never gates the caller: it starts
 * after mount, answers from the host's cache, and polls only while one of `profiles` still has
 * unmeasured plugins. `profiles === null` reads nothing.
 */
export function useClaudePluginWeights(
  profiles: readonly ClaudeAgentProfile[] | null,
  opts?: { cwd?: string | null }
): {
  reading: PluginWeightsReading | null
  weightOf: (profile: ClaudeAgentProfile) => ProfileContextWeight | null
  unavailable: boolean
} {
  const enabled = profiles !== null
  const cwd = opts?.cwd ?? null
  const [reading, setReading] = useState<PluginWeightsReading | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [round, setRound] = useState(0)

  const weightOf = useCallback(
    (profile: ClaudeAgentProfile) =>
      reading ? weighProfileContext(profile, reading.inventory, reading.measurements) : null,
    [reading]
  )
  const polling = useMemo(
    () =>
      profiles?.some((profile) => shouldPollWeights(weightOf(profile), reading?.pending ?? [])) ??
      false,
    [profiles, weightOf, reading]
  )

  useEffect(() => {
    if (!enabled) {
      return
    }
    let cancelled = false
    void callRuntimeRpc<PluginWeightsReading>(
      { kind: 'local' },
      'claudePlugins.weights',
      cwd ? { cwd } : {}
    )
      .then((next) => {
        if (!cancelled) {
          setReading(next)
          setUnavailable(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUnavailable(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [enabled, cwd, round])

  useEffect(() => {
    if (!polling) {
      return
    }
    const timer = setTimeout(() => setRound((current) => current + 1), PROFILE_WEIGHT_POLL_MS)
    return () => clearTimeout(timer)
  }, [polling, reading])

  return { reading, weightOf, unavailable: enabled && unavailable && !reading }
}

/**
 * Weight of one profile's start. A change to `profile` (a switch in an editor) recomputes from the
 * last reading without a new call.
 */
export function useProfileContextWeight(profile: ClaudeAgentProfile | null): {
  weight: ProfileContextWeight | null
  unavailable: boolean
} {
  const profiles = useMemo(() => (profile ? [profile] : null), [profile])
  const { weightOf, unavailable } = useClaudePluginWeights(profiles)
  const weight = profile ? weightOf(profile) : null
  return { weight, unavailable: unavailable && !weight }
}
