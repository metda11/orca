// Profile solar system panel: the area map's data (universe.read) drawn as a sun, roles as sectors,
// profiles as planets and plugins as satellites, with the same card and Start as the map. An HTML
// panel, because a components panel cannot draw free SVG. The geometry is a pure function in
// src/shared/agent-profile/universe/profile-solar-layout.ts; whether Start is open is the map's
// own decideProfileStart. Nothing here imports `orca` at runtime: the frame offers `window.orca`.
import { button, el } from './solar-dom'
import { drawSystem } from './solar-draw'
import { card, legend, profileList, weightsNote } from './solar-parts'
import {
  host,
  onStateChange,
  profiles,
  readGate,
  refresh,
  resetForWorkspaceChange,
  state
} from './solar-store'
import { frameCatalogLocale, S, U } from './solar-catalogs'

const POLL_MS = 3000
const root = document.getElementById('root') ?? document.body

function drawPanel(): void {
  // The page ships as English; screen readers pronounce the texts by `lang`.
  document.documentElement.lang = frameCatalogLocale()
  document.title = S.title
  const { load } = state
  if (!host) {
    root.replaceChildren(el('p', { class: 'note warning' }, S.noFrame))
    return
  }
  if (load.status === 'loading') {
    root.replaceChildren(el('p', { class: 'muted', role: 'status' }, U.loading))
    return
  }
  if (load.status === 'failed') {
    const missing = load.error.kind === 'refused' && load.error.detail === 'method_not_found'
    root.replaceChildren(
      el('p', { class: 'note danger' }, missing ? U.methodMissing : U.loadFailed[load.error.kind]),
      button(U.retry, () => void refresh(), 'outline')
    )
    return
  }
  const { view } = load
  const toolbar = el(
    'div',
    { class: 'toolbar' },
    el('h1', {}, S.title),
    button(U.refresh, () => void refresh(), 'ghost')
  )
  if (view.universe.roles.length === 0) {
    root.replaceChildren(
      toolbar,
      el('p', { class: 'muted' }, `${U.empty.title}. ${U.empty.description}`)
    )
    return
  }
  const selected = profiles(view).find(({ profile }) => profile.id === state.selected)
  root.replaceChildren(
    toolbar,
    weightsNote(view) ?? '',
    drawSystem(view),
    selected ? card(view, selected.profile, selected.role) : '',
    legend(),
    profileList(view)
  )
}

// ---------- boot ----------

onStateChange(drawPanel)
drawPanel()
void refresh()
if (host) {
  // Measurements arrive in the background: ask again while one runs and the panel can be seen.
  setInterval(() => {
    const { load } = state
    if (
      load.status === 'ready' &&
      load.view.universe.polling &&
      document.visibilityState === 'visible' &&
      !readGate.busy()
    ) {
      void refresh()
    }
  }, POLL_MS)
  // The frame gets no raw workspace id, so branch and name stand for the workspace; the first
  // event is the current context, which the first read already used.
  let seen: string | undefined
  host.on('workspace.changed', ({ context }) => {
    const workspace = context
      ? `${context.workspaceId ?? ''}|${context.branch}|${context.displayName}`
      : ''
    const moved = seen !== undefined && seen !== workspace
    seen = workspace
    if (moved) {
      resetForWorkspaceChange()
    }
  })
}
