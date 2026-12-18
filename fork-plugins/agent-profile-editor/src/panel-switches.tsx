import {
  Badge,
  Button,
  Callout,
  Heading,
  read,
  Row,
  Separator,
  Stack,
  Switch,
  Text
} from './orca-api'
import type {
  McpSwitchRow,
  PluginSwitchRow,
  ProfileEditorSwitchRows
} from '../../../src/shared/agent-profile/editor/agent-profile-switch-rows'
import type { UnusedPluginTip } from '../../../src/shared/agent-profile/editor/agent-profile-unused-tips'
import type { McpServerSource } from '../../../src/shared/agent-profile/editor/agent-profile-mcp-sources'
import { recopyChangesCommand } from '../../../src/shared/agent-profile/editor/agent-profile-mcp-recopy'
import { formatTokens, M } from './messages'
import { PluginModeRow } from './panel-profile-header'
import {
  openMcpServerForm,
  recopyMcp,
  setStrictMcp,
  toggleMcp,
  togglePlugin
} from './panel-draft-edits'
import { McpServerForm } from './panel-mcp-form'
import { mcpServerForm, type StoredDraft } from './panel-state'

function pluginDelta(row: PluginSwitchRow, locale: string): string {
  const parts: string[] = []
  if (row.measuredDelta !== null) {
    parts.push(M.delta.measured(formatTokens(row.measuredDelta, locale)))
  } else if (row.status === 'measuring') {
    parts.push(M.delta.measuring)
  } else if (row.status === 'failed') {
    parts.push(M.delta.failed)
  }
  if (row.estimatedDelta > 0) {
    parts.push(M.delta.estimated(formatTokens(row.estimatedDelta, locale)))
  }
  return parts.length > 0 ? parts.join(' · ') : M.delta.none
}

function organizationBadge(row: PluginSwitchRow): string {
  if (row.required) {
    return M.plugins.organizationRequired
  }
  return row.onInClaude ? M.plugins.organization : M.plugins.organizationOff
}

function PluginRow(props: {
  row: PluginSwitchRow
  editable: boolean
  inventoryKnown: boolean
  weightsKnown: boolean
  tip: UnusedPluginTip | undefined
  locale: string
}) {
  const { row, tip } = props
  return (
    <Stack gap="xs">
      <Row justify="between" align="center" gap="sm" wrap>
        <Switch
          label={row.name}
          checked={row.on}
          disabled={!props.editable || row.required}
          onChange={(on) => togglePlugin(row.id, on)}
        />
        <Row gap="xs" align="center">
          {row.synced ? <Badge tone="neutral">{organizationBadge(row)}</Badge> : null}
          {row.notInstalled && props.inventoryKnown ? (
            <Badge tone="warning">{M.plugins.notInstalled}</Badge>
          ) : null}
        </Row>
      </Row>
      <Text size="xs" muted>
        {row.notInstalled || !props.weightsKnown ? M.delta.none : pluginDelta(row, props.locale)}
      </Text>
      {tip ? (
        <Row>
          <Badge tone="warning">{M.tip.badge(tip.runs)}</Badge>
        </Row>
      ) : null}
    </Stack>
  )
}

export function PluginSwitches(props: {
  rows: ProfileEditorSwitchRows
  stored: StoredDraft
  editable: boolean
  inventoryKnown: boolean
  tips: Record<string, UnusedPluginTip>
  locale: string
}) {
  const { rows, stored, editable } = props
  const custom = stored.draft.enabledPlugins !== null
  // Without an inventory the default cannot be written out as a list, so nothing can be switched.
  const switchable = editable && (props.inventoryKnown || custom)
  return (
    <Stack gap="sm">
      <Heading level={2}>{M.plugins.title}</Heading>
      <PluginModeRow custom={custom} editable={editable} />
      {!custom && !stored.pluginListNoted && editable ? (
        <Text size="xs" muted>
          {M.plugins.firstSwitchNote}
        </Text>
      ) : null}
      {rows.plugins.length === 0 ? <Text muted>{M.plugins.empty}</Text> : null}
      {rows.plugins.map((row) => (
        <PluginRow
          key={row.id}
          row={row}
          editable={switchable}
          inventoryKnown={props.inventoryKnown}
          weightsKnown={props.inventoryKnown}
          tip={props.tips[row.id]}
          locale={props.locale}
        />
      ))}
    </Stack>
  )
}

function mcpNote(row: McpSwitchRow): string | null {
  if (row.source === 'plugin') {
    return M.mcp.fromPlugin
  }
  if (row.source === 'new') {
    return M.mcp.newServer
  }
  if (row.source === 'account') {
    return M.mcp.fromAccount
  }
  return row.source === 'workspace' ? M.mcp.fromWorkspace : null
}

/** The folder the weights and the copy check were read for, and the workspace's name. */
type FocusedWorkspace = { cwd: string | null; name: string | null }

/**
 * Which source a copy is compared with and copied again from. Main matches by name only, so for a
 * generic name (`github`) it can be another repository's server than the one the copy came from.
 */
function recopySourceNote(source: McpServerSource | undefined, workspace: FocusedWorkspace) {
  if (source?.kind === 'workspace') {
    // A copy asked for in another workspace keeps that folder; the name is the focused one's only.
    const name = source.cwd === workspace.cwd ? workspace.name : null
    return M.mcp.recopy.fromWorkspace(name ?? source.cwd)
  }
  return source?.kind === 'plugin' ? M.mcp.recopy.fromPlugin(source.pluginId) : null
}

/**
 * A profile server whose copy no longer matches its source (#120): marked with that source, and
 * while it is on in an editable draft one press copies it again on save (or keeps the old copy again).
 */
function McpCopyState(props: {
  row: McpSwitchRow
  editable: boolean
  source: McpServerSource | undefined
  /** The source main compared with and found a changed command in (#151). */
  commandChanged: boolean
  workspace: FocusedWorkspace
}) {
  const { row, commandChanged } = props
  // A copy asked for stays in the draft while the server is off, but only happens while it is on.
  const pending = row.recopy === true && row.on
  if (!row.stale && !pending) {
    return null
  }
  const note = recopySourceNote(props.source, props.workspace)
  return (
    <Stack gap="xs">
      <Row gap="xs" align="center" wrap>
        <Badge tone={pending ? 'accent' : commandChanged ? 'danger' : 'warning'}>
          {pending ? M.mcp.recopy.pending : M.mcp.recopy.stale}
        </Badge>
        {props.editable && row.on ? (
          <Button size="sm" variant="outline" onPress={() => recopyMcp(row.name, !pending)}>
            {pending ? M.mcp.recopy.keep : M.mcp.recopy.copy}
          </Button>
        ) : null}
      </Row>
      {commandChanged ? (
        <Text size="xs" tone="danger">
          {M.mcp.recopy.commandChanged}
        </Text>
      ) : null}
      {note ? (
        <Text size="xs" muted>
          {note}
        </Text>
      ) : null}
    </Stack>
  )
}

export function McpSwitches(props: {
  rows: ProfileEditorSwitchRows
  stored: StoredDraft
  editable: boolean
  weightsKnown: boolean
  locale: string
  /** The sources main compared the base profile's out-of-date copies with (#120). */
  staleSources: Readonly<Record<string, McpServerSource>>
  /** Per out-of-date copy, the names of the keys that differ (#151). */
  staleKeys: Readonly<Record<string, readonly string[]>>
  workspace: FocusedWorkspace
}) {
  const { rows, stored, editable, locale } = props
  const strict = stored.draft.mcpServerNames !== null
  const difference = rows.strict.estimatedWithoutStrict - rows.strict.estimatedWithStrict
  return (
    <Stack gap="sm">
      <Heading level={2}>{M.mcp.title}</Heading>
      <Switch
        label={M.mcp.strictLabel}
        checked={strict}
        disabled={!editable}
        onChange={setStrictMcp}
      />
      <Text size="xs" muted>
        {M.mcp.strictHint}
        {props.weightsKnown && difference !== 0
          ? ` ${
              difference > 0
                ? M.mcp.strictSaves(formatTokens(difference, locale))
                : M.mcp.strictCosts(formatTokens(-difference, locale))
            }`
          : ''}
      </Text>
      {stored.draft.profileMcpServerNames.length === 0 &&
      stored.draft.mcpServerNames?.length === 0 ? (
        <Callout tone="neutral">{M.mcp.noProfileServers}</Callout>
      ) : null}
      {rows.mcp.length > 0 ? <Separator /> : null}
      {rows.mcp.map((row) => (
        // Note under the switch, like the plugin rows: side by side they overlap in a 320 px sidebar (#107).
        <Stack key={`${row.source}:${row.name}`} gap="xs">
          <Switch
            label={row.name}
            checked={row.on}
            disabled={!editable || !row.switchable}
            onChange={(on) => toggleMcp(row.name, on)}
          />
          <Text size="xs" muted>
            {[
              mcpNote(row),
              row.unapproved ? M.mcp.unapproved : null,
              !row.on && row.source !== 'profile' ? M.mcp.notLoaded : null,
              props.weightsKnown && row.estimatedDelta > 0
                ? M.delta.estimated(formatTokens(row.estimatedDelta, locale))
                : null
            ]
              .filter((part): part is string => part !== null)
              .join(' · ')}
          </Text>
          <McpCopyState
            row={row}
            editable={editable}
            // A copy asked for goes to the source in the draft; that is what the save sends.
            source={
              (row.recopy ? stored.draft.mcpServerSources?.[row.name] : undefined) ??
              props.staleSources[row.name]
            }
            commandChanged={recopyChangesCommand(
              props.staleSources[row.name],
              props.staleKeys[row.name]
            )}
            workspace={props.workspace}
          />
        </Stack>
      ))}
      {strict && editable ? <AddMcpServer rows={rows} /> : null}
      <Text size="xs" muted>
        {strict ? M.mcp.copyNote : M.mcp.readOnlyNote}
      </Text>
    </Stack>
  )
}

/** The button that opens the form, or the form itself; names already listed cannot be taken again. */
function AddMcpServer(props: { rows: ProfileEditorSwitchRows }) {
  const form = read(mcpServerForm)
  if (!form) {
    return (
      <Row>
        <Button size="sm" variant="outline" icon="add" onPress={openMcpServerForm}>
          {M.mcp.add.open}
        </Button>
      </Row>
    )
  }
  // A new server that is switched off may be typed again under its name; it is replaced.
  const taken = new Set(
    props.rows.mcp.filter((row) => row.source !== 'new' || row.on).map((row) => row.name)
  )
  return <McpServerForm form={form} takenNames={taken} />
}
