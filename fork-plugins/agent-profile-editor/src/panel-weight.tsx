import { Box, Callout, Heading, Progress, Stack, Text } from './orca-api'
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
      <WeightLine label={M.weight.total} value={`${prefix}${formatTokens(total, locale)}`} strong />
      <WeightLine
        label={M.weight.measured}
        value={`${prefix}${formatTokens(bar.measured, locale)}`}
      />
      <WeightLine label={M.weight.estimated} value={formatTokens(bar.estimated, locale)} />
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

// One weight line: the label wraps, the number never does. KeyValue's value column gave the
// number almost no width in a 320 px sidebar, so it broke one digit per line (#82). The value
// box does not shrink, so it keeps the width of the whole number. The universe card uses it too (#103).
export function WeightLine(props: { label: string; value: string; strong?: boolean }) {
  const weight = props.strong ? 'semibold' : 'regular'
  return (
    <Box direction="row" justify="between" align="start" gap="sm">
      <Box grow shrink>
        <Text weight={weight} muted={!props.strong}>
          {props.label}
        </Text>
      </Box>
      <Box shrink={false}>
        <Text weight={weight}>{props.value}</Text>
      </Box>
    </Box>
  )
}
