import { plugin, read, set } from './orca-api'
import { failureFromPanelRequestError } from '../../../src/shared/agent-profile/editor/editor-failure'
import { createLatestGate } from '../../../src/shared/agent-profile/editor/latest-gate'
import type { UniverseReadAnswer } from '../../../src/shared/agent-profile/universe/universe-answers'
import { editorHint, selectedProfileId, universeLoad, universeStart } from './universe-state'

const readGate = createLatestGate()
const READ_TIMEOUT_MS = 45_000
const START_TIMEOUT_MS = 120_000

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

export function selectProfile(profileId: string | null): void {
  set(selectedProfileId, profileId)
  set(editorHint, null)
  set(universeStart, { status: 'idle' })
}

export function resetForWorkspaceChange(): void {
  selectProfile(null)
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
  if (answer.ok) {
    set(universeStart, { status: 'started', profileId })
    return
  }
  set(universeStart, { status: 'failed', profileId, answer })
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
