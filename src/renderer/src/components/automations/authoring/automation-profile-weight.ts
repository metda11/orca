import { uiNumberFormat } from '@/i18n/ui-intl-formatters'
import type { ProfileContextWeight } from '../../../../../shared/agent-profile/profile-context-weight'

export const PROFILE_WEIGHT_POLL_MS = 3000

// uiNumberFormat caches by option identity, so this must stay a module constant.
const WHOLE_TOKENS: Intl.NumberFormatOptions = { maximumFractionDigits: 0 }

/**
 * Whole tokens in the UI language (24.637 in German), like the editor and map panels; the numbers
 * are projections, not exact counts. Components pass useIntlLocale() so a language switch re-renders.
 */
export function formatWeightTokens(tokens: number, intlLocale?: string): string {
  return uiNumberFormat(WHOLE_TOKENS, intlLocale).format(Math.round(tokens))
}

/**
 * Polling runs only while an active plugin of the profile is still unmeasured and the host reports
 * it as queued or running. A failed measurement leaves `pending` of the weight set but not of the
 * reading, so the lower bound stays on screen without a loop.
 */
export function shouldPollWeights(
  weight: Pick<ProfileContextWeight, 'pending'> | null,
  hostPending: readonly string[]
): boolean {
  if (!weight || weight.pending.length === 0) {
    return false
  }
  const queued = new Set(hostPending)
  return weight.pending.some((id) => queued.has(id))
}
