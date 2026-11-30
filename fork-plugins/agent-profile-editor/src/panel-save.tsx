import { Button, Callout, Row, Stack, Text } from './orca-api'
import { M } from './messages'
import { discardChanges, saveDraft } from './panel-actions'
import type { SaveState, StoredDraft } from './panel-state'

export function SaveSection(props: {
  stored: StoredDraft
  save: SaveState
  dirty: boolean
  idError: string | undefined
  usageNote: string | null
}) {
  const { stored, save, dirty } = props
  const creating = stored.mode === 'create'
  const saving = save.status === 'saving'
  const canSave =
    !saving && stored.draft.name.trim() !== '' && props.idError === undefined && (creating || dirty)
  return (
    <Stack gap="sm">
      <Row gap="xs">
        <Button disabled={!canSave} onPress={() => void saveDraft()}>
          {saving ? M.save.saving : creating ? M.save.create : M.save.save}
        </Button>
        <Button variant="outline" disabled={saving || !dirty} onPress={discardChanges}>
          {M.save.discard}
        </Button>
      </Row>
      {save.status === 'saved' ? <Callout tone="success">{M.save.saved}</Callout> : null}
      {save.status === 'refused' ? (
        <Callout tone="danger" title={M.save.failureTitle}>
          {M.save.reasons[save.reason]}
        </Callout>
      ) : null}
      {save.status === 'failed' ? (
        <Callout tone="danger" title={M.save.failureTitle}>
          {M.save.requestFailed[save.error.kind]}
        </Callout>
      ) : null}
      <Text size="xs" muted>
        {M.tipsBasis}
        {props.usageNote ? ` ${props.usageNote}` : ''}
      </Text>
    </Stack>
  )
}
