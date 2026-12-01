import { Badge, Box, List, ListItem, Row, Stack, Table, Text } from './orca-api'
import type {
  UniverseLayout,
  MapPluginTile,
  MapProfileTile
} from '../../../src/shared/agent-profile/universe/profile-universe-layout'
import type {
  ProfileUniverse,
  UniverseProfile
} from '../../../src/shared/agent-profile/universe/profile-universe'
import { formatTokens, U } from './universe-messages'
import { selectProfile } from './universe-actions'

const pct = (value: number): `${number}%` => `${value}%`

type TileLook = {
  background: 'none' | 'muted' | 'card' | 'accent' | 'warning'
  border: boolean | 'accent' | 'warning' | 'neutral'
  text: string
}

/** Colour is never the only signal: every special tile also says so in words (the badge or the text). */
function tileLook(tile: MapPluginTile, locale: string): TileLook {
  if (tile.kind === 'more') {
    return { background: 'none', border: true, text: U.more.plugins(tile.count) }
  }
  if (tile.kind === 'mcp') {
    return {
      background: 'warning',
      border: 'warning',
      text: `${U.badge.mcp} ${formatTokens(tile.tokens, locale)}`
    }
  }
  const { plugin } = tile
  const tokens = plugin.tokens === null ? '' : ` ${formatTokens(plugin.tokens, locale)}`
  if (plugin.state === 'pending') {
    return { background: 'muted', border: true, text: `${plugin.name} …` }
  }
  if (plugin.state === 'failed' || plugin.state === 'unmeasurable') {
    return { background: 'none', border: 'warning', text: `${plugin.name} ?` }
  }
  if (plugin.synced) {
    return {
      background: 'muted',
      border: 'neutral',
      text: `${plugin.name}${tokens} ${U.badge.synced}`
    }
  }
  if (plugin.shared) {
    return {
      background: 'accent',
      border: 'accent',
      text: `${plugin.name}${tokens} ${U.badge.shared(plugin.sharedCount)}`
    }
  }
  return { background: 'card', border: true, text: `${plugin.name}${tokens}` }
}

function shortText(tile: MapPluginTile, look: TileLook): string {
  if (tile.kind === 'plugin' && tile.plugin.shared && !tile.plugin.synced) {
    return `×${tile.plugin.sharedCount}`
  }
  return look.text.split(' ')[0]
}

function PluginTile(props: { tile: MapPluginTile; locale: string }) {
  const { tile } = props
  const look = tileLook(tile, props.locale)
  return (
    <Box
      height={pct(tile.heightPct)}
      minHeight={0}
      background={look.background}
      border={look.border}
      radius="sm"
      paddingX="xs"
      align="center"
      direction="row"
      justify="start"
    >
      {tile.label === 'none' ? null : (
        <Text size="xs" truncate>
          {tile.label === 'full' ? look.text : shortText(tile, look)}
        </Text>
      )}
    </Box>
  )
}

function ProfileTile(props: {
  tile: MapProfileTile
  profile: UniverseProfile | undefined
  locale: string
}) {
  const { tile, profile } = props
  const tokens = profile?.tokens
  const subtitle =
    tokens === null || tokens === undefined
      ? ''
      : `${profile?.lowerBound ? `${U.atLeast} ` : ''}${formatTokens(tokens.total, props.locale)}`
  return (
    <Box
      width={pct(tile.widthPct)}
      direction="column"
      minHeight={0}
      border
      radius="md"
      background="card"
    >
      {/* A list item, not a button: its title and weight shorten with an ellipsis, so a narrow
          sidebar never pushes the name past the tile (a button keeps its full text width). */}
      <List label={tile.name}>
        <ListItem
          title={tile.name}
          {...(subtitle && tile.label === 'full' ? { description: subtitle } : {})}
          onPress={() => selectProfile(tile.profileId)}
        />
      </List>
      {tile.tiles.length > 0 ? (
        <Box direction="column" grow minHeight={0} gap="none" padding="xs">
          {tile.tiles.map((plugin, index) => (
            <PluginTile key={`${tile.profileId}:${index}`} tile={plugin} locale={props.locale} />
          ))}
        </Box>
      ) : null}
    </Box>
  )
}

export function UniverseMap(props: {
  layout: UniverseLayout
  universe: ProfileUniverse
  locale: string
}) {
  const { layout, universe, locale } = props
  const profiles = new Map(
    universe.roles.flatMap((role) => role.profiles).map((profile) => [profile.id, profile])
  )
  return (
    <Box direction="column" height={layout.heightPx} gap="xs">
      {layout.roles.map((role) => (
        <Box
          key={role.key || 'none'}
          height={pct(role.heightPct)}
          minHeight={0}
          direction="column"
          border
          radius="md"
          background="muted"
          padding="xs"
        >
          <Row justify="between" gap="xs">
            <Text size="xs" weight="semibold" truncate>
              {role.label ?? U.unnamedRole}
            </Text>
            {role.hiddenProfiles > 0 ? (
              <Text size="xs" muted truncate>
                {U.more.profiles(role.hiddenProfiles)}
              </Text>
            ) : null}
          </Row>
          <Box direction="column" grow minHeight={0} gap="xs">
            {role.rows.map((row, index) => (
              <Box
                key={`${role.key}:${index}`}
                direction="row"
                align="stretch"
                height={pct(row.heightPct)}
                minHeight={0}
                gap="xs"
              >
                {row.profiles.map((tile) => (
                  <ProfileTile
                    key={tile.profileId}
                    tile={tile}
                    profile={profiles.get(tile.profileId)}
                    locale={locale}
                  />
                ))}
              </Box>
            ))}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

export function UniverseLegend() {
  return (
    <Stack gap="xs">
      <Text size="xs" muted>
        {U.legend.area}
      </Text>
      {/* A badge never wraps, so it carries only the short term; the explanation wraps beside it. */}
      {(
        [
          ['accent', U.legend.shared],
          ['neutral', U.legend.synced],
          ['warning', U.legend.mcp]
        ] as const
      ).map(([tone, entry]) => (
        <Text key={tone} size="xs" muted>
          <Badge tone={tone}>{entry.term}</Badge> {entry.text}
        </Text>
      ))}
      <Text size="xs" muted>
        {U.legend.pending}
      </Text>
    </Stack>
  )
}

/** The keyboard and narrow-sidebar way to the same profiles: a tile is a click target, a row is Enter. */
export function UniverseTable(props: { universe: ProfileUniverse; locale: string }) {
  const rows = props.universe.roles.flatMap((role) =>
    role.profiles.map((profile) => ({
      key: profile.id,
      cells: {
        profile: profile.name,
        role: role.label ?? U.unnamedRole,
        weight:
          profile.tokens === null
            ? U.unknownWeight
            : `${profile.lowerBound ? `${U.atLeast} ` : ''}${formatTokens(profile.tokens.total, props.locale)}`,
        plugins: profile.implicitPlugins && profile.tokens === null ? '–' : profile.plugins.length
      }
    }))
  )
  return (
    <Table
      label={U.tableLabel}
      columns={[
        { key: 'profile', label: U.columns.profile, minWidth: 'md' },
        { key: 'role', label: U.columns.role, hideBelow: 'sm' },
        { key: 'weight', label: U.columns.weight, align: 'end' },
        { key: 'plugins', label: U.columns.plugins, align: 'end', hideBelow: 'md' }
      ]}
      rows={rows}
      // Orca's Table only acts on Enter or a double click; a click, or Space after the arrows, only
      // selects. Selecting a row opens its card too, so one click reaches a profile like a map tile.
      selectionMode="single"
      onSelectionChange={({ keys }) => {
        if (keys[0] !== undefined) {
          selectProfile(keys[0])
        }
      }}
      onRowAction={({ key }) => selectProfile(key)}
    />
  )
}
