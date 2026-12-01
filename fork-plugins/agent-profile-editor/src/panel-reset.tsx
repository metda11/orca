// Reset of a default profile copy that no longer matches its template (outdated or edited).
import { atom, Button, Callout, plugin, read, Row, set, Stack, Text } from './orca-api'
import { freshAgentProfileId } from '../../../src/shared/agent-profile/editor/agent-profile-copy'
import type {
  AgentProfileEditorEntry,
  AgentProfileResetDefaultRefusal
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import {
  failureFromPanelRequestError,
  type EditorFailure
} from '../../../src/shared/agent-profile/editor/editor-failure'
import { M } from './messages'
import { refreshSnapshot } from './panel-actions'
import { takenIds } from './panel-state'

type ResetState =
  | { status: 'idle' }
  | { status: 'resetting'; id: string }
  | { status: 'done'; id: string; backupId?: string }
  | { status: 'refused'; id: string; reason: AgentProfileResetDefaultRefusal }
  | { status: 'failed'; id: string; error: EditorFailure }

export const resetState = atom<ResetState>('reset', { status: 'idle' })

/** Only a default copy that drifted from its template gets the reset; a current one has nothing to reset. */
export function canResetDefault(entry: AgentProfileEditorEntry | null): boolean {
  return (
    entry?.origin === 'default' &&
    (entry.defaultState === 'outdated' || entry.defaultState === 'edited')
  )
}

export async function resetDefault(id: string): Promise<void> {
  if (read(resetState).status === 'resetting') {
    return
  }
  set(resetState, { status: 'resetting', id })
  let answer
  try {
    answer = await plugin.request('editor.resetDefault', { id }, { timeoutMs: 30_000 })
  } catch (error) {
    set(resetState, { status: 'failed', id, error: failureFromPanelRequestError(error) })
    return
  }
  if (!answer.ok) {
    set(resetState, { status: 'failed', id, error: answer.error })
    return
  }
  if (!answer.result.ok) {
    set(resetState, { status: 'refused', id, reason: answer.result.reason })
    return
  }
  set(resetState, {
    status: 'done',
    id,
    ...(answer.result.backupId ? { backupId: answer.result.backupId } : {})
  })
  // The untouched draft follows the new digest through reconcileDraft.
  await refreshSnapshot()
}

export function ResetDefault(props: { entry: AgentProfileEditorEntry | null }) {
  const { entry } = props
  const state = read(resetState)
  const id = entry?.profile.id ?? null
  const result = state.status !== 'idle' && state.id === id ? state : null
  return (
    <Stack gap="sm">
      {entry && canResetDefault(entry) ? (
        <Callout
          tone="warning"
          title={entry.defaultState === 'edited' ? M.reset.editedTitle : M.reset.outdatedTitle}
        >
          <Stack gap="sm">
            <Text size="sm">
              {entry.defaultState === 'edited'
                ? M.reset.edited(freshAgentProfileId(entry.profile.id, takenIds(), 'edited'))
                : M.reset.outdated}
            </Text>
            <Row>
              <Button
                size="sm"
                disabled={result?.status === 'resetting'}
                onPress={() => void resetDefault(entry.profile.id)}
              >
                {result?.status === 'resetting' ? M.reset.resetting : M.reset.button}
              </Button>
            </Row>
          </Stack>
        </Callout>
      ) : null}
      {result?.status === 'done' ? (
        <Callout tone="success">
          {result.backupId ? M.reset.doneWithBackup(result.backupId) : M.reset.done}
        </Callout>
      ) : null}
      {result?.status === 'refused' ? (
        <Callout tone="danger" title={M.reset.failureTitle}>
          {M.reset.reasons[result.reason]}
        </Callout>
      ) : null}
      {result?.status === 'failed' ? (
        <Callout tone="danger" title={M.reset.failureTitle}>
          {M.save.requestFailed[result.error.kind]}
        </Callout>
      ) : null}
    </Stack>
  )
}
