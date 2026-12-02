import {
  Badge,
  Button,
  Callout,
  Field,
  Input,
  read,
  Row,
  Select,
  Stack,
  Text,
  Textarea
} from './orca-api'
import { isSafeAgentProfileId } from '../../../src/shared/agent-profile/claude-profile-files'
import type {
  AgentProfileEditability,
  AgentProfileEditorEntry
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import { M } from './messages'
import {
  cancelPendingSwitch,
  confirmPendingSwitch,
  reloadBase,
  requestSwitch,
  saveAsCopy
} from './panel-actions'
import { backToClaudeDefault, setId, setName, setText } from './panel-draft-edits'
import { draftNotice, entryOf, loadState, pendingSwitch, type StoredDraft } from './panel-state'
import { ResetDefault } from './panel-reset'

const UNSAVED = '__draft__'

const optionLabel = (entry: AgentProfileEditorEntry): string =>
  `${entry.profile.name} (${entry.profile.accountId !== undefined ? M.badges.account : M.badges[entry.origin]})`

export function ProfileHeader(props: {
  entries: readonly AgentProfileEditorEntry[]
  stored: StoredDraft
  editability: AgentProfileEditability
}) {
  const { entries, stored, editability } = props
  const creating = stored.mode === 'create'
  const options = entries.map((entry) => ({ value: entry.profile.id, label: optionLabel(entry) }))
  if (creating) {
    options.unshift({ value: UNSAVED, label: `${stored.draft.name || M.newProfileName} (unsaved)` })
  }
  return (
    <Stack gap="sm">
      <Select
        label={M.profileLabel}
        value={creating ? UNSAVED : (stored.baseId ?? '')}
        options={options}
        onChange={(id) => (id === UNSAVED ? undefined : requestSwitch({ kind: 'select', id }))}
      />
      <Row gap="xs">
        <Button
          size="sm"
          variant="outline"
          icon="add"
          onPress={() => requestSwitch({ kind: 'new' })}
        >
          {M.newProfile}
        </Button>
        <Button
          size="sm"
          variant="outline"
          icon="copy"
          disabled={stored.baseId === null}
          onPress={() => requestSwitch({ kind: 'copy' })}
        >
          {M.copyProfile}
        </Button>
      </Row>
      {editability.kind === 'copy-only' ? (
        <Callout tone="neutral" title={M.readOnlyTitle}>
          <Stack gap="sm">
            <Text size="sm">{M.copyOnly[editability.reason]}</Text>
            <Row>
              <Button size="sm" onPress={() => requestSwitch({ kind: 'copy' })}>
                {M.copyToEdit}
              </Button>
            </Row>
          </Stack>
        </Callout>
      ) : null}
      {creating ? null : <ResetDefault entry={entryOf(entries, stored.baseId)} />}
    </Stack>
  )
}

/** Restored, changed-meanwhile and vanished drafts, and the question before unsaved changes are dropped. */
export function DraftNotices() {
  const notice = read(draftNotice)
  const pending = read(pendingSwitch)
  return (
    <Stack gap="sm">
      {pending ? (
        <Callout tone="warning" title={M.save.confirmDiscardTitle}>
          <Row gap="xs">
            <Button size="sm" tone="danger" onPress={confirmPendingSwitch}>
              {M.save.confirmDiscard}
            </Button>
            <Button size="sm" variant="outline" onPress={cancelPendingSwitch}>
              {M.save.keepEditing}
            </Button>
          </Row>
        </Callout>
      ) : null}
      {notice === 'restored' ? <Callout tone="neutral">{M.save.restored}</Callout> : null}
      {notice === 'gone' ? <Callout tone="warning">{M.save.gone}</Callout> : null}
      {notice === 'changed' ? (
        <Callout tone="warning" title={M.save.changedTitle}>
          <Stack gap="sm">
            <Text size="sm">{M.save.changed}</Text>
            <Row gap="xs">
              <Button size="sm" variant="outline" onPress={reloadBase}>
                {M.save.reload}
              </Button>
              <Button size="sm" variant="outline" onPress={saveAsCopy}>
                {M.save.saveAsCopy}
              </Button>
            </Row>
          </Stack>
        </Callout>
      ) : null}
    </Stack>
  )
}

export function idErrorOf(stored: StoredDraft, takenIds: readonly string[]): string | undefined {
  if (stored.mode !== 'create') {
    return undefined
  }
  if (!isSafeAgentProfileId(stored.draft.id)) {
    return M.fields.idInvalid
  }
  return takenIds.includes(stored.draft.id) ? M.fields.idTaken : undefined
}

export function ProfileFields(props: { stored: StoredDraft; editable: boolean }) {
  const { stored, editable } = props
  const state = read(loadState)
  const takenIds = state.status === 'ready' ? state.catalog.takenIds : []
  const { draft } = stored
  const idError = idErrorOf(stored, takenIds)
  return (
    <Stack gap="sm">
      {stored.mode === 'create' ? (
        <Field label={M.fields.id} description={M.fields.idHint} error={idError}>
          <Input
            label={M.fields.id}
            labelHidden
            value={draft.id}
            maxLength={64}
            invalid={idError !== undefined}
            disabled={!editable}
            onChange={setId}
          />
        </Field>
      ) : (
        <Text size="xs" muted>
          {M.fields.id}: {draft.id}
        </Text>
      )}
      <Field label={M.fields.name} error={draft.name.trim() ? undefined : M.fields.nameRequired}>
        <Input
          label={M.fields.name}
          labelHidden
          value={draft.name}
          maxLength={200}
          invalid={!draft.name.trim()}
          disabled={!editable}
          onChange={setName}
        />
      </Field>
      <Input
        label={M.fields.group}
        value={draft.group ?? ''}
        maxLength={200}
        disabled={!editable}
        onChange={(value) => setText('group', value)}
      />
      <Textarea
        label={M.fields.description}
        value={draft.description ?? ''}
        rows={3}
        maxLength={4000}
        disabled={!editable}
        onChange={(value) => setText('description', value)}
      />
      <Textarea
        label={M.fields.permissionsNote}
        value={draft.permissionsNote ?? ''}
        rows={2}
        maxLength={4000}
        disabled={!editable}
        onChange={(value) => setText('permissionsNote', value)}
      />
      <Text size="xs" muted>
        {M.unchangedNote}
      </Text>
    </Stack>
  )
}

export function PluginModeRow(props: { custom: boolean; editable: boolean }) {
  return (
    <Row justify="between" align="center" gap="xs" wrap>
      <Badge tone={props.custom ? 'accent' : 'neutral'}>
        {props.custom ? M.plugins.mode.custom : M.plugins.mode.default}
      </Badge>
      {props.custom ? (
        <Button size="sm" variant="ghost" disabled={!props.editable} onPress={backToClaudeDefault}>
          {M.plugins.backToDefault}
        </Button>
      ) : null}
    </Row>
  )
}
