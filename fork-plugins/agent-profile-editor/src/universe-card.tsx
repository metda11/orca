import {
  Badge,
  Button,
  Callout,
  Heading,
  KeyValue,
  Row,
  Separator,
  Stack,
  Text,
  read
} from './orca-api'
import type {
  UniversePlugin,
  UniverseProfile
} from '../../../src/shared/agent-profile/universe/profile-universe'
import { decideProfileStart } from '../../../src/shared/agent-profile/universe/profile-start-decision'
import type { UniverseView } from '../../../src/shared/agent-profile/universe/universe-view'
import { formatTokens, U } from './universe-messages'
import { openInEditor, selectProfile, startProfile } from './universe-actions'
import { editorHint, universeStart, type UniverseStart } from './universe-state'

function PluginLine(props: { plugin: UniversePlugin; locale: string }) {
  const { plugin } = props
  const tokens =
    plugin.tokens === null
      ? plugin.state === 'pending'
        ? '…'
        : plugin.state === 'unknown'
          ? ''
          : '?'
      : formatTokens(plugin.tokens, props.locale)
  return (
    <Row justify="between" align="center" gap="sm">
      <Text size="sm" truncate>
        {plugin.name}
      </Text>
      <Row gap="xs" align="center">
        {plugin.synced ? <Badge tone="neutral">{U.badge.synced}</Badge> : null}
        {plugin.shared ? <Badge tone="accent">{U.badge.shared(plugin.sharedCount)}</Badge> : null}
        {plugin.state === 'pending' ? <Badge tone="neutral">{U.badge.measuring}</Badge> : null}
        {plugin.state === 'failed' || plugin.state === 'unmeasurable' ? (
          <Badge tone="warning">{U.badge.failed}</Badge>
        ) : null}
        <Text size="sm" muted>
          {tokens}
        </Text>
      </Row>
    </Row>
  )
}

function StartResult(props: { start: UniverseStart; profileId: string }) {
  const { start } = props
  if (start.status === 'started' && start.profileId === props.profileId) {
    return <Callout tone="success">{U.start.started}</Callout>
  }
  if (start.status !== 'failed' || start.profileId !== props.profileId) {
    return null
  }
  const { answer } = start
  const text =
    answer.code === 'runtime_failed'
      ? U.start.runtime[answer.error.kind]
      : answer.message || U.start.runtime.failed
  const findings = 'findings' in answer ? (answer.findings ?? []) : []
  return (
    <Callout tone="danger" title={U.start.failedTitle}>
      <Stack gap="xs">
        <Text size="sm">{text}</Text>
        {findings.length > 0 ? (
          <Stack gap="xs">
            <Text size="xs" muted>
              {U.start.findings}
            </Text>
            {findings.map((finding) => (
              <Text key={`${finding.code}:${finding.subject}`} size="xs">
                {finding.message}
              </Text>
            ))}
          </Stack>
        ) : null}
      </Stack>
    </Callout>
  )
}

function originBadge(profile: UniverseProfile) {
  const label = profile.accountLinked ? U.badge.account : U.badge[profile.origin]
  return <Badge tone="neutral">{label}</Badge>
}

export function UniverseCard(props: {
  view: UniverseView
  profile: UniverseProfile
  locale: string
}) {
  const { view, profile, locale } = props
  const start = read(universeStart)
  const hint = read(editorHint)
  const decision = decideProfileStart({
    entry: { accountLinked: profile.accountLinked },
    expectedDigest: profile.digest,
    currentDigest: profile.digest,
    host: view.workspace.host
  })
  const starting = start.status === 'starting' && start.profileId === profile.id
  const prefix = profile.lowerBound ? `${U.atLeast} ` : ''
  const sharedElsewhere = (plugin: UniversePlugin) => plugin.shared && plugin.sharedCount > 1
  return (
    <Stack gap="md">
      <Button variant="ghost" size="sm" icon="collapse" onPress={() => selectProfile(null)}>
        {U.card.back}
      </Button>
      <Stack gap="xs">
        <Row justify="between" align="center" gap="sm">
          <Heading level={2}>{profile.name}</Heading>
          {originBadge(profile)}
        </Row>
        {profile.description ? <Text size="sm">{profile.description}</Text> : null}
        {profile.permissionsNote ? (
          <Text size="xs" muted>
            {profile.permissionsNote}
          </Text>
        ) : null}
      </Stack>

      <Stack gap="xs">
        <Button
          disabled={decision.kind === 'refuse' || start.status === 'starting'}
          onPress={() => void startProfile(profile.id)}
        >
          {starting ? U.start.starting : U.start.button(view.workspace.label ?? '…')}
        </Button>
        {decision.kind === 'refuse' ? (
          <Text size="xs" tone="warning">
            {U.start.refused[decision.code]}
          </Text>
        ) : null}
        <StartResult start={start} profileId={profile.id} />
        <Button
          variant="outline"
          size="sm"
          icon="edit"
          onPress={() => void openInEditor(profile.id)}
        >
          {profile.editable ? U.editor.open : U.editor.view}
        </Button>
        {hint?.profileId === profile.id && !hint.opened ? (
          <Text size="xs" muted>
            {U.editor.hint}
          </Text>
        ) : null}
      </Stack>
      <Separator />

      <KeyValue
        label={U.card.weight}
        items={
          profile.tokens === null
            ? [{ label: U.card.weight, value: U.unknownWeight }]
            : [
                {
                  label: U.card.weight,
                  value: `${prefix}${formatTokens(profile.tokens.total, locale)}`
                },
                {
                  label: U.card.measured,
                  value: `${prefix}${formatTokens(profile.tokens.measured, locale)}`
                },
                { label: U.card.estimated, value: formatTokens(profile.tokens.estimated, locale) }
              ]
        }
      />
      <Stack gap="xs">
        <Heading level={3}>{U.card.brings}</Heading>
        {profile.implicitPlugins && profile.plugins.length === 0 ? (
          <Text size="sm" muted>
            {U.card.implicitPlugins}
          </Text>
        ) : profile.plugins.length === 0 ? (
          <Text size="sm" muted>
            {U.card.noPlugins}
          </Text>
        ) : (
          profile.plugins.map((plugin) => (
            <Stack key={plugin.id} gap="none">
              <PluginLine plugin={plugin} locale={locale} />
              {sharedElsewhere(plugin) ? (
                <Text size="xs" muted>
                  {U.card.sharedWith(plugin.sharedCount - 1)}
                </Text>
              ) : null}
            </Stack>
          ))
        )}
        {profile.mcp && profile.mcp.count > 0 ? (
          <Text size="sm" tone="warning">
            {U.card.mcpEstimated(profile.mcp.count, formatTokens(profile.mcp.tokens, locale))}
          </Text>
        ) : null}
      </Stack>
      {profile.switchesOff !== null ? (
        <Stack gap="xs">
          <Heading level={3}>{U.card.switchesOff}</Heading>
          <Text size="sm" muted={profile.switchesOff.length === 0}>
            {profile.switchesOff.length === 0 ? U.card.nothingOff : profile.switchesOff.join(', ')}
          </Text>
        </Stack>
      ) : null}
      <KeyValue
        items={[
          ...(profile.model ? [{ label: U.card.model, value: profile.model }] : []),
          {
            label: U.card.permissions,
            value: [
              profile.permissionMode ?? 'default',
              ...(profile.allowedTools > 0 ? [U.card.toolsAllowed(profile.allowedTools)] : []),
              ...(profile.disallowedTools > 0 ? [U.card.toolsDenied(profile.disallowedTools)] : [])
            ].join(' · ')
          }
        ]}
      />
      {profile.unmeasured > 0 ? (
        <Text size="xs" tone="warning">
          {U.card.unmeasured(profile.unmeasured)}
        </Text>
      ) : null}
      {profile.unknownPlugins.length > 0 ? (
        <Text size="xs" tone="warning">
          {U.card.unknown(profile.unknownPlugins.length)}
        </Text>
      ) : null}
      {profile.unmeasuredPluginDirs > 0 ? (
        <Text size="xs" muted>
          {U.card.dirs(profile.unmeasuredPluginDirs)}
        </Text>
      ) : null}
    </Stack>
  )
}
