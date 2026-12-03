import { plugin, read, set } from './orca-api'
import {
  copyAgentProfileForEditing,
  freshAgentProfileId
} from '../../../src/shared/agent-profile/editor/agent-profile-copy'
import {
  draftBaseState,
  draftFromProfile,
  editorFieldsOf,
  newAgentProfileDraft
} from '../../../src/shared/agent-profile/editor/agent-profile-draft'
import type {
  AgentProfileEditorEntry,
  AgentProfileSaveRequest
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import { failureFromPanelRequestError } from '../../../src/shared/agent-profile/editor/editor-failure'
import { createLatestGate } from '../../../src/shared/agent-profile/editor/latest-gate'
import {
  draftNotice,
  entryOf,
  isDraftDirty,
  loadedState,
  loadState,
  mcpServerForm,
  pendingSwitch,
  saveState,
  storedDraft,
  takenIds,
  usageState,
  withoutStaleMcpCopies,
  type PendingSwitch,
  type StoredDraft
} from './panel-state'
import type { SnapshotAnswer } from './protocol'
import { M } from './messages'

const snapshotGate = createLatestGate()
const weightsGate = createLatestGate()
let firstSnapshot = true

const SNAPSHOT_TIMEOUT_MS = 45_000

function seedEdit(entry: Pick<AgentProfileEditorEntry, 'profile' | 'digest'>): StoredDraft {
  const draft = draftFromProfile(entry.profile)
  return {
    draft,
    initial: draft,
    mode: 'update',
    baseId: entry.profile.id,
    baseDigest: entry.digest,
    stash: null,
    idTouched: true,
    pluginListNoted: draft.enabledPlugins !== null
  }
}

function seedCopy(entry: AgentProfileEditorEntry): StoredDraft {
  const draft = draftFromProfile(copyAgentProfileForEditing(entry.profile, takenIds()))
  return {
    draft,
    initial: draft,
    mode: 'create',
    baseId: entry.profile.id,
    baseDigest: entry.digest,
    stash: null,
    idTouched: false,
    pluginListNoted: draft.enabledPlugins !== null
  }
}

function seedNew(): StoredDraft {
  const draft = newAgentProfileDraft(M.newProfileName, takenIds())
  return {
    draft,
    initial: draft,
    mode: 'create',
    baseId: null,
    baseDigest: null,
    stash: null,
    idTouched: false,
    pluginListNoted: false
  }
}

function adopt(stored: StoredDraft | null): void {
  set(storedDraft, stored)
  set(draftNotice, null)
  set(pendingSwitch, null)
  set(mcpServerForm, null)
  set(saveState, { status: 'idle' })
}

/** Keeps the stored draft honest against a fresh catalog: refreshes an untouched one, flags a stale or vanished base. */
function reconcileDraft(entries: readonly AgentProfileEditorEntry[]): void {
  const stored = read(storedDraft)
  const wasFirst = firstSnapshot
  firstSnapshot = false
  const first = entries[0] ?? null
  if (!stored) {
    adopt(first ? seedEdit(first) : null)
    return
  }
  if (stored.baseId === null) {
    return
  }
  const state = draftBaseState({ baseId: stored.baseId, baseDigest: stored.baseDigest }, entries)
  const dirty = isDraftDirty(stored)
  if (state === 'gone') {
    adopt(first ? seedEdit(first) : null)
    set(draftNotice, 'gone')
  } else if (stored.mode === 'update' && !dirty) {
    const entry = entryOf(entries, stored.baseId)
    if (entry && entry.digest !== stored.baseDigest) {
      set(storedDraft, seedEdit(entry))
    }
  } else if (state === 'changed') {
    set(draftNotice, 'changed')
  } else if (wasFirst && dirty) {
    set(draftNotice, 'restored')
  }
}

/** Loads catalog and weights. */
export async function refreshSnapshot(): Promise<void> {
  const isLatest = snapshotGate.begin()
  // The snapshot carries its own weights; a poll started for an older workspace must not overwrite them.
  weightsGate.begin().settle()
  let answer: SnapshotAnswer
  try {
    answer = await plugin.request('editor.snapshot', {}, { timeoutMs: SNAPSHOT_TIMEOUT_MS })
  } catch (error) {
    answer = { ok: false, error: failureFromPanelRequestError(error) }
  }
  if (!isLatest()) {
    return
  }
  if (!answer.ok) {
    if (read(loadState).status !== 'ready') {
      set(loadState, { status: 'failed', error: answer.error })
    }
    return
  }
  set(loadState, { status: 'ready', ...answer.snapshot })
  reconcileDraft(answer.snapshot.catalog.entries)
}

export async function refreshWeights(): Promise<void> {
  if (weightsGate.busy()) {
    return
  }
  const isLatest = weightsGate.begin()
  try {
    const weights = await plugin.request('editor.weights', {}, { timeoutMs: SNAPSHOT_TIMEOUT_MS })
    const state = loadedState()
    if (isLatest() && state) {
      set(loadState, { ...state, weights })
    }
  } catch {
    // The next poll or reload tries again; the numbers on screen stay.
  } finally {
    isLatest.settle()
  }
}

export function weightsArePending(): boolean {
  const state = loadedState()
  return state?.weights.status === 'ready' && state.weights.reading.pending.length > 0
}

/**
 * Shows the profile the universe panel or Orca's start picker asked for, handed out once by the worker. Unsaved changes
 * are asked about first, like any switch; a profile the catalog does not know after a reload is dropped.
 */
export async function applyEditorTarget(): Promise<void> {
  let taken
  try {
    taken = await plugin.request('editor.takeTarget', {}, { timeoutMs: 10_000 })
  } catch {
    return
  }
  const { profileId } = taken
  if (profileId === null) {
    return
  }
  const known = () => entryOf(loadedState()?.catalog.entries ?? [], profileId) !== null
  if (!known()) {
    await refreshSnapshot()
  }
  if (known()) {
    requestSwitch({ kind: 'select', id: profileId })
  }
}

/** The recent runs, asked for once per panel run and never in the way of the editor. */
export async function ensureUsage(): Promise<void> {
  if (read(usageState) !== null) {
    return
  }
  set(usageState, 'loading')
  try {
    set(usageState, await plugin.request('editor.usage', {}, { timeoutMs: 90_000 }))
  } catch {
    set(usageState, { status: 'unavailable' })
  }
}

function applySwitch(target: Exclude<PendingSwitch, null>): void {
  const state = loadedState()
  if (!state) {
    return
  }
  const { entries } = state.catalog
  if (target.kind === 'new') {
    adopt(seedNew())
    return
  }
  if (target.kind === 'select') {
    const entry = entryOf(entries, target.id)
    if (entry) {
      adopt(seedEdit(entry))
    }
    return
  }
  const entry = entryOf(entries, read(storedDraft)?.baseId ?? null)
  if (entry) {
    adopt(seedCopy(entry))
  }
}

/** Switching away from unsaved changes asks first, inline: a dialog would not open in a panel. */
export function requestSwitch(target: Exclude<PendingSwitch, null>): void {
  if (isDraftDirty(read(storedDraft))) {
    set(pendingSwitch, target)
    return
  }
  applySwitch(target)
}

export function confirmPendingSwitch(): void {
  const target = read(pendingSwitch)
  if (target) {
    applySwitch(target)
  }
}

export function cancelPendingSwitch(): void {
  set(pendingSwitch, null)
}

export function discardChanges(): void {
  const stored = read(storedDraft)
  if (!stored) {
    return
  }
  adopt({ ...stored, draft: stored.initial, stash: null })
}

/** Starts again from what is stored now, for a draft whose base moved on. */
export function reloadBase(): void {
  const stored = read(storedDraft)
  const entry = entryOf(loadedState()?.catalog.entries ?? [], stored?.baseId ?? null)
  if (stored && entry) {
    adopt(stored.mode === 'update' ? seedEdit(entry) : seedCopy(entry))
  }
}

/** Keeps the draft's fields but saves them as a new profile based on the one it was editing. */
export function saveAsCopy(): void {
  const stored = read(storedDraft)
  if (!stored) {
    return
  }
  const draft = {
    ...stored.draft,
    id: freshAgentProfileId(stored.draft.id, takenIds(), 'copy'),
    name: `${stored.draft.name} (copy)`
  }
  adopt({ ...stored, draft, initial: stored.initial, mode: 'create', idTouched: false })
}

export async function saveDraft(): Promise<void> {
  const stored = read(storedDraft)
  if (!stored || read(saveState).status === 'saving') {
    return
  }
  set(saveState, { status: 'saving' })
  const request: AgentProfileSaveRequest = {
    mode: stored.mode,
    id: stored.draft.id,
    ...(stored.mode === 'create' && stored.baseId ? { baseId: stored.baseId } : {}),
    ...(stored.mode === 'update' && stored.baseDigest ? { baseDigest: stored.baseDigest } : {}),
    fields: editorFieldsOf(stored.draft)
  }
  let answer
  try {
    answer = await plugin.request('editor.save', request, { timeoutMs: 30_000 })
  } catch (error) {
    set(saveState, { status: 'failed', error: failureFromPanelRequestError(error) })
    return
  }
  if (!answer.ok) {
    set(saveState, { status: 'failed', error: answer.error })
    return
  }
  if (!answer.result.ok) {
    set(saveState, { status: 'refused', reason: answer.result.reason })
    if (answer.result.reason === 'conflict') {
      set(draftNotice, 'changed')
    }
    return
  }
  // The save answer itself re-seeds the draft (update mode, new digest), so a failed or superseded snapshot cannot leave it stale.
  adopt(seedEdit(answer.result))
  // Likewise the copies main just took over again are current now (#120).
  set(
    loadState,
    withoutStaleMcpCopies(
      read(loadState),
      answer.result.profile.id,
      request.fields.mcpServerRecopy ?? []
    )
  )
  firstSnapshot = false
  set(saveState, { status: 'saved' })
  await refreshSnapshot()
}
