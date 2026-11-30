import { Callout, Heading, KeyValue, Progress, Row, Stack, Text } from './orca-api'
import type { ProfileWeightBar } from '../../../src/shared/agent-profile/editor/agent-profile-weight-bar'
import { formatTokens, M } from './messages'
import type { WeightsAnswer } from './protocol'

export function WeightSection(props: {
  weights: WeightsAnswer
  bar: ProfileWeightBar | null
  locale: string
}) {
  const { weights, bar, locale } = props
  const accountOnly = 'scope' in weights.target ? weights.target.reason : null
  if (weights.status === 'unavailable' || !bar) {
    return (
      <Stack gap="sm">
        <Heading level={2}>{M.weight.title}</Heading>
        <Callout tone="warning" title={M.weight.unavailableTitle}>
          {weights.status === 'unavailable'
            ? M.weight.unavailable[weights.error.kind]
            : M.weight.unavailable.failed}
        </Callout>
      </Stack>
    )
  }
  const total = bar.measured + bar.estimated
  const prefix = bar.atLeast ? `${M.weight.atLeast} ` : ''
  const measuring = weights.reading.pending.filter(
    (id) => !weights.reading.failed.includes(id)
  ).length
  return (
    <Stack gap="sm">
      <Heading level={2}>{M.weight.title}</Heading>
      <Progress label={M.weight.total} value={bar.percent} />
      <Row justify="between" align="center">
        <Text weight="semibold">{M.weight.total}</Text>
        <Text weight="semibold">
          {prefix}
          {formatTokens(total, locale)}
        </Text>
      </Row>
      <KeyValue
        items={[
          { label: M.weight.measured, value: `${prefix}${formatTokens(bar.measured, locale)}` },
          { label: M.weight.estimated, value: formatTokens(bar.estimated, locale) }
        ]}
      />
      {bar.atLeast ? (
        <Text size="xs" muted>
          {M.weight.measuring(measuring)}
        </Text>
      ) : null}
      {bar.failedPlugins.length > 0 ? (
        <Text size="xs" tone="warning">
          {M.weight.failed(bar.failedPlugins.length)}
        </Text>
      ) : null}
      {bar.unknownPlugins.length > 0 ? (
        <Text size="xs" tone="warning">
          {M.weight.unknown(bar.unknownPlugins.length)}
        </Text>
      ) : null}
      {bar.unmeasuredPluginDirs > 0 ? (
        <Text size="xs" muted>
          {M.weight.dirs(bar.unmeasuredPluginDirs)}
        </Text>
      ) : null}
      {accountOnly ? (
        <Text size="xs" muted>
          {M.weight.accountOnly[accountOnly]} {M.weight.mcpJsonNote}
        </Text>
      ) : null}
    </Stack>
  )
}
