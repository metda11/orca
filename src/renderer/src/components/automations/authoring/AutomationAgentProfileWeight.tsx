import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { ClaudeAgentProfile } from '../../../../../shared/agent-profile/agent-profile-types'
import type { ProfileContextWeight } from '../../../../../shared/agent-profile/profile-context-weight'
import { formatWeightTokens } from './automation-profile-weight'
import { useProfileContextWeight } from './use-profile-context-weight'

/** Measured and estimated shares of a profile's context, kept apart; shared by the automation editor and the start picker. */
export function AgentProfileWeightLines({
  weight,
  unavailable
}: {
  weight: ProfileContextWeight | null
  unavailable: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  if (unavailable) {
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        {t('automations.agentProfile.weightUnavailable', 'Context weight is not available here.')}
      </p>
    )
  }
  if (!weight) {
    return (
      <p className="mt-1 text-xs text-muted-foreground">
        {t('automations.agentProfile.weightMeasuring', 'Measuring context weight…')}
      </p>
    )
  }
  const measuring = weight.pending.length > 0
  const measuredTokens = formatWeightTokens(weight.measured.tokens, intlLocale)
  return (
    <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
      <p>
        {measuring
          ? t(
              'automations.agentProfile.weightMeasuredPending',
              'Measured: at least {{tokens}} tokens (plugins), {{count}} still measuring',
              {
                tokens: measuredTokens,
                count: weight.pending.length,
                defaultValue_one:
                  'Measured: at least {{tokens}} tokens (plugins), {{count}} still measuring'
              }
            )
          : t('automations.agentProfile.weightMeasured', 'Measured: {{tokens}} tokens (plugins)', {
              tokens: measuredTokens
            })}
      </p>
      <p>
        {t(
          'automations.agentProfile.weightEstimated',
          'Estimated: about {{tokens}} tokens ({{count}} MCP servers, flat guess per server)',
          {
            tokens: formatWeightTokens(weight.estimated.tokens, intlLocale),
            count: weight.estimated.mcpServers.length,
            defaultValue_one:
              'Estimated: about {{tokens}} tokens ({{count}} MCP server, flat guess per server)'
          }
        )}
      </p>
    </div>
  )
}

/** Context a start of the chosen profile loads, measured and estimated shares kept apart. */
export function AutomationAgentProfileWeight({
  profile
}: {
  profile: ClaudeAgentProfile
}): React.JSX.Element | null {
  const { weight, unavailable } = useProfileContextWeight(profile)
  return <AgentProfileWeightLines weight={weight} unavailable={unavailable} />
}
