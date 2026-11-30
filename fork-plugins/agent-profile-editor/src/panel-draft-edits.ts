import { read, set, update } from './orca-api'
import { freshAgentProfileId } from '../../../src/shared/agent-profile/editor/agent-profile-copy'
import {
  resetPluginsToClaudeDefault,
  setStrictMcpScope,
  toggleMcpServerInDraft,
  togglePluginInDraft
} from '../../../src/shared/agent-profile/editor/agent-profile-draft'
import type { AgentProfileDraft } from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import {
  loadState,
  saveState,
  storedDraft,
  takenIds,
  weightReadingOf,
  type StoredDraft
} from './panel-state'

// Changes to the draft the person is typing; each also clears a stale "saved" or error message.
function editDraft(change: (stored: StoredDraft) => StoredDraft): void {
  update(storedDraft, (stored) => (stored ? change(stored) : stored))
  if (read(saveState).status !== 'saving') {
    set(saveState, { status: 'idle' })
  }
}

const patch = (stored: StoredDraft, next: Partial<AgentProfileDraft>): StoredDraft => ({
  ...stored,
  draft: { ...stored.draft, ...next }
})

export function setName(name: string): void {
  const taken = takenIds()
  editDraft((stored) =>
    patch(stored, {
      name,
      ...(stored.mode === 'create' && !stored.idTouched
        ? { id: freshAgentProfileId(name, taken) }
        : {})
    })
  )
}

export function setId(id: string): void {
  editDraft((stored) => ({ ...patch(stored, { id }), idTouched: true }))
}

export function setText(field: 'group' | 'description' | 'permissionsNote', value: string): void {
  editDraft((stored) => patch(stored, { [field]: value }))
}

export function togglePlugin(id: string, on: boolean): void {
  const inventory = weightReadingOf(read(loadState)).reading.inventory
  editDraft((stored) => ({
    ...stored,
    draft: togglePluginInDraft(stored.draft, inventory, id, on),
    pluginListNoted: true
  }))
}

export function backToClaudeDefault(): void {
  editDraft((stored) => ({ ...stored, draft: resetPluginsToClaudeDefault(stored.draft) }))
}

export function setStrictMcp(on: boolean): void {
  editDraft((stored) => {
    const next = setStrictMcpScope(stored.draft, stored.stash, on)
    return { ...stored, draft: next.draft, stash: next.stash }
  })
}

export function toggleMcp(name: string, on: boolean): void {
  editDraft((stored) => ({ ...stored, draft: toggleMcpServerInDraft(stored.draft, name, on) }))
}
