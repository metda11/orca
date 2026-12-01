import { plugin, read, set } from './orca-api'
import { failureFromPanelRequestError } from '../../../src/shared/agent-profile/editor/editor-failure'
import { createLatestGate } from '../../../src/shared/agent-profile/editor/latest-gate'
import type {
  UniversePreflightAnswer,
  UniverseReadAnswer
} from '../../../src/shared/agent-profile/universe/universe-answers'
import { createStartGuard } from '../../../src/shared/agent-profile/universe/start-guard'
import {
  editorHint,
  selectedProfileId,
  universeLoad,
  universePreflight,
  universeStart
} from './universe-state'

const readGate = createLatestGate()
const preflightGate = createLatestGate()
const startGuard = createStartGuard()
const READ_TIMEOUT_MS = 45_000
const START_TIMEOUT_MS = 120_000
const PREFLIGHT_TIMEOUT_MS = 45_000

/** Reads the map. A reload that fails keeps the map on screen; only the first load shows the failure. */
export async function refreshUniverse(): Promise<void> {
  const isLatest = readGate.begin()
  let answer: UniverseReadAnswer
  try {
    answer = await plugin.request('universe.read', {}, { timeoutMs: READ_TIMEOUT_MS })
  } catch (error) {
    answer = { ok: false, error: failureFromPanelRequestError(error) }
  }
  if (!isLatest()) {
    return
  }
  isLatest.settle()
  if (answer.ok) {
    set(universeLoad, { status: 'ready', view: answer.view })
    const selected = read(selectedProfileId)
    const stillThere = answer.view.universe.roles.some((role) =>
      role.profiles.some((profile) => profile.id === selected)
    )
    if (selected !== null && !stillThere) {
      set(selectedProfileId, null)
    }
  } else if (read(universeLoad).status !== 'ready') {
    set(universeLoad, { status: 'failed', error: answer.error })
  }
}

/** A poll tick: skipped while a read is still running, so slow answers never pile up. */
export function refreshUniverseUnlessBusy(): void {
  if (!readGate.busy()) {
    void refreshUniverse()
  }
}

/**
 * Asks main what a start of this profile would find wrong in the map's workspace. Only the newest
 * answer counts, and only while the card still shows that profile.
 */
export async function checkPreflight(profileId: string): Promise<void> {
  const state = read(universeLoad)
  const fingerprint = state.status === 'ready' ? state.view.workspace.fingerprint : null
  if (fingerprint === null) {
    set(universePreflight, { status: 'idle' })
    return
  }
  const isLatest = preflightGate.begin()
  set(universePreflight, { status: 'checking', profileId })
  let answer: UniversePreflightAnswer
  try {
    answer = await plugin.request(
      'universe.preflight',
      { profileId, fingerprint },
      { timeoutMs: PREFLIGHT_TIMEOUT_MS }
    )
  } catch (error) {
    answer = { status: 'unavailable', error: failureFromPanelRequestError(error) }
  }
  if (!isLatest()) {
    return
  }
  isLatest.settle()
  if (read(selectedProfileId) === profileId) {
    set(universePreflight, { status: 'done', profileId, answer })
  }
}

export function selectProfile(profileId: string | null): void {
  set(selectedProfileId, profileId)
  set(editorHint, null)
  // A start that is still running keeps its state, so the Start button stays disabled until it ends.
  if (read(universeStart).status !== 'starting') {
    set(universeStart, { status: 'idle' })
  }
  if (profileId === null) {
    preflightGate.begin()
    set(universePreflight, { status: 'idle' })
  } else {
    void checkPreflight(profileId)
  }
}

export function resetForWorkspaceChange(): void {
  startGuard.reset()
  selectProfile(null)
  set(universeStart, { status: 'idle' })
  set(universeLoad, { status: 'loading' })
}

/** Starts the profile the card shows, in the workspace the map was drawn for. */
export async function startProfile(profileId: string): Promise<void> {
  const state = read(universeLoad)
  if (state.status !== 'ready' || read(universeStart).status === 'starting') {
    return
  }
  const { view } = state
  const profile = view.universe.roles
    .flatMap((role) => role.profiles)
    .find((candidate) => candidate.id === profileId)
  if (!profile || view.workspace.fingerprint === null) {
    return
  }
  const ticket = startGuard.begin()
  if (!ticket) {
    return
  }
  set(universeStart, { status: 'starting', profileId })
  let answer
  try {
    answer = await plugin.request(
      'universe.start',
      {
        profileId,
        expectedDigest: profile.digest,
        fingerprint: view.workspace.fingerprint
      },
      { timeoutMs: START_TIMEOUT_MS }
    )
  } catch (error) {
    ticket.finish()
    if (!ticket.isCurrent()) {
      return
    }
    set(universeStart, {
      status: 'failed',
      profileId,
      answer: {
        ok: false,
        code: 'runtime_failed',
        message: '',
        error: failureFromPanelRequestError(error)
      }
    })
    return
  }
  ticket.finish()
  // The workspace changed while the start ran: the answer belongs to the old workspace, drop it.
  if (!ticket.isCurrent()) {
    return
  }
  if (answer.ok) {
    set(universeStart, { status: 'started', profileId })
    return
  }
  set(universeStart, { status: 'failed', profileId, answer })
  // The machine changed since the card asked: ask again so Start closes until it is fixed.
  if (answer.code === 'preflight_failed' && read(selectedProfileId) === profileId) {
    void checkPreflight(profileId)
  }
  // The map no longer matches what Orca has: draw it again from the truth.
  if (['stale', 'unknown', 'workspace_changed', 'no_workspace'].includes(answer.code)) {
    void refreshUniverse()
  }
}

export async function openInEditor(profileId: string): Promise<void> {
  try {
    const answer = await plugin.request('universe.openEditor', { profileId }, { timeoutMs: 20_000 })
    set(editorHint, { profileId, opened: answer.opened })
  } catch {
    set(editorHint, { profileId, opened: false })
  }
}
