import { read, set, update } from './orca-api'
import { freshAgentProfileId } from '../../../src/shared/agent-profile/editor/agent-profile-copy'
import {
  addNewMcpServerToDraft,
  resetPluginsToClaudeDefault,
  setStrictMcpScope,
  toggleMcpServerInDraft,
  togglePluginInDraft
} from '../../../src/shared/agent-profile/editor/agent-profile-draft'
import type { AgentProfileDraft } from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import { setMcpServerRecopy } from '../../../src/shared/agent-profile/editor/agent-profile-mcp-recopy'
import {
  EMPTY_NEW_MCP_SERVER_FORM,
  parseNewMcpServerForm,
  type NewMcpServerForm
} from '../../../src/shared/agent-profile/editor/agent-profile-new-mcp-server'
import { strictMcpServerCandidates } from '../../../src/shared/agent-profile/editor/agent-profile-switch-rows'
import {
  loadState,
  mcpServerForm,
  saveState,
  staleMcpCopiesOf,
  storedDraft,
  takenIds,
  weightReadingOf,
  workspaceCwdOf,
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

/** A workspace or plugin server records where its config comes from; main copies it on save. */
export function toggleMcp(name: string, on: boolean): void {
  const state = read(loadState)
  const { reading } = weightReadingOf(state)
  editDraft((stored) => {
    const candidate = strictMcpServerCandidates(stored.draft, reading, workspaceCwdOf(state)).find(
      (entry) => entry.name === name
    )
    return { ...stored, draft: toggleMcpServerInDraft(stored.draft, name, on, candidate?.source) }
  })
}

/**
 * Copies one of the profile's own servers again on save, from the source main compared it with
 * (#120); `on` false keeps the stored copy. Main reads the config, the panel sends the source only.
 */
export function recopyMcp(name: string, on: boolean): void {
  const state = read(loadState)
  editDraft((stored) => {
    const source = on ? (staleMcpCopiesOf(state, stored.baseId)[name] ?? null) : null
    if (on && !source) {
      return stored
    }
    return { ...stored, draft: setMcpServerRecopy(stored.draft, name, source) }
  })
}

export function openMcpServerForm(): void {
  set(mcpServerForm, { ...EMPTY_NEW_MCP_SERVER_FORM })
}

export function closeMcpServerForm(): void {
  set(mcpServerForm, null)
}

export function editMcpServerForm(change: Partial<NewMcpServerForm>): void {
  update(mcpServerForm, (form) => (form ? { ...form, ...change } : form))
}

/** Adds the form's server when it passes the same check main runs, then closes the form. */
export function submitMcpServerForm(takenNames: ReadonlySet<string>): void {
  const form = read(mcpServerForm)
  const parsed = form ? parseNewMcpServerForm(form, takenNames) : null
  if (!parsed?.ok) {
    return
  }
  editDraft((stored) => ({
    ...stored,
    draft: addNewMcpServerToDraft(stored.draft, parsed.name, parsed.config)
  }))
  set(mcpServerForm, null)
}
