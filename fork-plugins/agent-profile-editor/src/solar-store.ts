// State and worker requests of the solar-system panel: the same requests and guards as the area map
// (universe-actions.ts), through `window.orca.plugin` instead of the components module.
import type {} from './protocol'
import type { OrcaFrameApi } from 'orca/frame'
import { failureFromPanelRequestError } from '../../../src/shared/agent-profile/editor/editor-failure'
import { createLatestGate } from '../../../src/shared/agent-profile/editor/latest-gate'
import type {
  UniverseProfile,
  UniverseRole
} from '../../../src/shared/agent-profile/universe/profile-universe'
import type { UniverseReadAnswer } from '../../../src/shared/agent-profile/universe/universe-answers'
import { createStartGuard } from '../../../src/shared/agent-profile/universe/start-guard'
import type { UniverseView } from '../../../src/shared/agent-profile/universe/universe-view'
import { formatTokens, U } from './universe-messages'
import type { UniverseLoad, UniverseStart } from './universe-state'

const READ_TIMEOUT_MS = 45_000
const START_TIMEOUT_MS = 120_000

export const host = (globalThis as { orca?: OrcaFrameApi }).orca

type State = {
  load: UniverseLoad
  selected: string | null
  hovered: string | null
  start: UniverseStart
  editorHint: { profileId: string; opened: boolean } | null
}

export const state: State = {
  load: { status: 'loading' },
  selected: null,
  hovered: null,
  start: { status: 'idle' },
  editorHint: null
}
export const readGate = createLatestGate()
const startGuard = createStartGuard()
export const locale = (): string => host?.locale ?? navigator.language

let redraw: () => void = () => {}
/** The panel's render function; every state change below ends with it. */
export function onStateChange(render: () => void): void {
  redraw = render
}
export const render = (): void => redraw()

export function profiles(view: UniverseView): { profile: UniverseProfile; role: UniverseRole }[] {
  return view.universe.roles.flatMap((role) => role.profiles.map((profile) => ({ profile, role })))
}

export function weightText(profile: UniverseProfile): string {
  if (profile.tokens === null) {
    return U.unknownWeight
  }
  const prefix = profile.lowerBound ? `${U.atLeast} ` : ''
  return U.tokens(`${prefix}${formatTokens(profile.tokens.total, locale())}`)
}

export async function refresh(): Promise<void> {
  if (!host) {
    return
  }
  const isLatest = readGate.begin()
  let answer: UniverseReadAnswer
  try {
    answer = await host.plugin.request('universe.read', {}, { timeoutMs: READ_TIMEOUT_MS })
  } catch (error) {
    answer = { ok: false, error: failureFromPanelRequestError(error) }
  }
  if (!isLatest()) {
    return
  }
  isLatest.settle()
  if (answer.ok) {
    state.load = { status: 'ready', view: answer.view }
    const ids = new Set(profiles(answer.view).map(({ profile }) => profile.id))
    if (state.selected !== null && !ids.has(state.selected)) {
      select(null)
    }
  } else if (state.load.status !== 'ready') {
    // A reload that fails keeps the drawing; only the first load shows the failure.
    state.load = { status: 'failed', error: answer.error }
  }
  render()
}

export function select(profileId: string | null): void {
  state.selected = profileId
  state.editorHint = null
  if (state.start.status !== 'starting') {
    state.start = { status: 'idle' }
  }
}

export async function startProfile(profile: UniverseProfile): Promise<void> {
  const { load } = state
  if (!host || load.status !== 'ready' || state.start.status === 'starting') {
    return
  }
  const { fingerprint } = load.view.workspace
  if (fingerprint === null) {
    return
  }
  const ticket = startGuard.begin()
  if (!ticket) {
    return
  }
  state.start = { status: 'starting', profileId: profile.id }
  render()
  let answer
  try {
    answer = await host.plugin.request(
      'universe.start',
      { profileId: profile.id, expectedDigest: profile.digest, fingerprint },
      { timeoutMs: START_TIMEOUT_MS }
    )
  } catch (error) {
    answer = {
      ok: false as const,
      code: 'runtime_failed' as const,
      message: '',
      error: failureFromPanelRequestError(error)
    }
  }
  ticket.finish()
  // The workspace changed while the start ran: the answer belongs to the old workspace.
  if (!ticket.isCurrent()) {
    return
  }
  state.start = answer.ok
    ? { status: 'started', profileId: profile.id }
    : { status: 'failed', profileId: profile.id, answer }
  render()
  if (
    !answer.ok &&
    ['stale', 'unknown', 'workspace_changed', 'no_workspace'].includes(answer.code)
  ) {
    void refresh()
  }
}

export async function openInEditor(profileId: string): Promise<void> {
  if (!host) {
    return
  }
  try {
    const answer = await host.plugin.request(
      'universe.openEditor',
      { profileId },
      { timeoutMs: 20_000 }
    )
    state.editorHint = { profileId, opened: answer.opened }
  } catch {
    state.editorHint = { profileId, opened: false }
  }
  render()
}

/** A workspace switch: forget the old map and its start, then read again. */
export function resetForWorkspaceChange(): void {
  startGuard.reset()
  select(null)
  state.start = { status: 'idle' }
  state.load = { status: 'loading' }
  render()
  void refresh()
}
