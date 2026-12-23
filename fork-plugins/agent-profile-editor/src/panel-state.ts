import { atom, read } from './orca-api'
import type {
  AgentProfileDraft,
  AgentProfileEditorEntry,
  AgentProfileSaveRefusal,
  ProfileLoadoutUsage,
  ProfileWeightReading
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import { isAgentProfileDraftDirty } from '../../../src/shared/agent-profile/editor/agent-profile-draft'
import type { NewMcpServerForm } from '../../../src/shared/agent-profile/editor/agent-profile-new-mcp-server'
import type { EditorFailure } from '../../../src/shared/agent-profile/editor/editor-failure'
import type { McpServerSource } from '../../../src/shared/agent-profile/editor/agent-profile-mcp-sources'
import type { EditorSnapshot } from './protocol'

export type LoadState =
  | { status: 'loading' }
  | { status: 'failed'; error: EditorFailure }
  | ({ status: 'ready' } & EditorSnapshot)

/** The draft the person is working on; persisted, so a closed panel does not lose it. */
export type StoredDraft = {
  draft: AgentProfileDraft
  /** What the draft started as; it is dirty when it differs. */
  initial: AgentProfileDraft
  mode: 'create' | 'update'
  /** The profile an update replaces, or a copy starts from; null for a blank new profile. */
  baseId: string | null
  /** Digest of that profile when the draft started; a save refuses when it moved on. */
  baseDigest: string | null
  /** MCP server names parked while the strict scope is off. */
  stash: string[] | null
  /** The person typed the ID themselves, so the name no longer suggests it. */
  idTouched: boolean
  /** The plugin default was already turned into a list once; the note is shown until then. */
  pluginListNoted: boolean
}

export type DraftNotice = null | 'restored' | 'changed' | 'gone'

export type SaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved' }
  | { status: 'refused'; reason: AgentProfileSaveRefusal }
  | { status: 'failed'; error: EditorFailure }

export type PendingSwitch =
  | null
  | { kind: 'select'; id: string }
  | { kind: 'new' }
  | { kind: 'copy' }

export const loadState = atom<LoadState>('load', { status: 'loading' })
export const storedDraft = atom<StoredDraft | null>('draft', null, {
  persist: 'plugin',
  version: 1
})
export const draftNotice = atom<DraftNotice>('draftNotice', null)
export const saveState = atom<SaveState>('save', { status: 'idle' })
export const usageState = atom<ProfileLoadoutUsage | 'loading' | null>('usage', null)
/** A switch that would drop unsaved changes waits here for the person's answer. */
export const pendingSwitch = atom<PendingSwitch>('pendingSwitch', null)
/**
 * The open "new MCP server" form. Not persisted: whatever is typed here (a pasted token too) is
 * gone when the panel closes; only a checked server with `${VAR}` references enters the draft.
 */
export const mcpServerForm = atom<NewMcpServerForm | null>('mcpServerForm', null)

export const entryOf = (
  entries: readonly AgentProfileEditorEntry[],
  id: string | null
): AgentProfileEditorEntry | null => entries.find((entry) => entry.profile.id === id) ?? null

export const isDraftDirty = (stored: StoredDraft | null): boolean =>
  stored !== null && isAgentProfileDraftDirty(stored.initial, stored.draft)

/** The weights as the switch rows read them; without an inventory the plugin list is just what the draft names. */
export function weightReadingOf(state: LoadState): {
  reading: ProfileWeightReading
  known: boolean
} {
  if (state.status === 'ready' && state.weights.status === 'ready') {
    return { reading: state.weights.reading, known: true }
  }
  return {
    reading: {
      inventory: { plugins: [], workspaceMcpServers: [] },
      measurements: {},
      pending: [],
      failed: []
    },
    known: false
  }
}

/** The folder the weights were read for: the focused workspace on this machine, or null. */
export function workspaceCwdOf(state: LoadState): string | null {
  if (state.status !== 'ready') {
    return null
  }
  const { params } = state.weights.target
  return 'cwd' in params ? params.cwd : null
}

/**
 * The base profile's servers main found out of date, each with the source to copy it again from
 * (#120). A copy in progress shares its base's servers; a blank new profile has none.
 */
export function staleMcpCopiesOf(
  state: LoadState,
  baseId: string | null
): Readonly<Record<string, McpServerSource>> {
  if (state.status !== 'ready' || baseId === null || state.mcpCopies?.status !== 'ready') {
    return {}
  }
  return state.mcpCopies.stale[baseId] ?? {}
}

/** The names of the keys that differ, per out-of-date server of the base profile (#151); empty from an older Orca. */
export function staleMcpCopyKeysOf(
  state: LoadState,
  baseId: string | null
): Readonly<Record<string, readonly string[]>> {
  if (state.status !== 'ready' || baseId === null || state.mcpCopies?.status !== 'ready') {
    return {}
  }
  return state.mcpCopies.changedKeys?.[baseId] ?? {}
}

/**
 * The state with `names` of profile `profileId` no longer out of date: a save just copied them again,
 * so they stay unmarked even when the snapshot after the save fails.
 */
export function withoutStaleMcpCopies(
  state: LoadState,
  profileId: string,
  names: readonly string[]
): LoadState {
  if (state.status !== 'ready' || state.mcpCopies?.status !== 'ready' || names.length === 0) {
    return state
  }
  const servers = state.mcpCopies.stale[profileId]
  if (!servers) {
    return state
  }
  const dropped = new Set(names)
  const left = Object.fromEntries(Object.entries(servers).filter(([name]) => !dropped.has(name)))
  const { [profileId]: _old, ...others } = state.mcpCopies.stale
  return {
    ...state,
    mcpCopies: {
      ...state.mcpCopies,
      stale: Object.keys(left).length > 0 ? { ...others, [profileId]: left } : others
    }
  }
}

export function loadedState() {
  const state = read(loadState)
  return state.status === 'ready' ? state : null
}

export const takenIds = (): Set<string> => new Set(loadedState()?.catalog.takenIds ?? [])
