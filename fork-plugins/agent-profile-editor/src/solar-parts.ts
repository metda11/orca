// The HTML parts of the solar-system panel around the drawing: notes, legend, list and card.
import { decideProfileStart } from '../../../src/shared/agent-profile/universe/profile-start-decision'
import type {
  UniverseProfile,
  UniverseRole
} from '../../../src/shared/agent-profile/universe/profile-universe'
import type { UniverseView } from '../../../src/shared/agent-profile/universe/universe-view'
import { S } from './solar-messages'
import { button, el, roleClass } from './solar-dom'
import { satelliteTitle } from './solar-draw'
import {
  locale,
  openInEditor,
  render,
  select,
  startProfile,
  state,
  weightText
} from './solar-store'
import { findingText, formatTokens, M, U } from './solar-catalogs'

export function weightsNote(view: UniverseView): HTMLElement | null {
  const { weights } = view
  if (weights.status === 'workspace') {
    return null
  }
  if (weights.status === 'account-only') {
    return el(
      'p',
      { class: 'note' },
      `${M.weight.accountOnly[weights.reason]} ${M.weight.mcpJsonNote}`
    )
  }
  return el(
    'p',
    { class: 'note warning' },
    `${M.weight.unavailable[weights.error.kind]} ${U.weights.unavailable}`
  )
}

export function legend(): HTMLElement {
  return el(
    'details',
    { class: 'legend' },
    el('summary', {}, S.legend.title),
    el(
      'ul',
      {},
      el('li', {}, S.legend.area),
      el('li', {}, S.legend.roles),
      el('li', {}, S.legend.shared),
      el('li', {}, S.legend.synced),
      el('li', {}, S.legend.mcp),
      el('li', {}, S.legend.pending)
    )
  )
}

/** The list is the narrow-sidebar and screen-reader way to every planet, grouped by role. */
export function profileList(view: UniverseView): HTMLElement {
  const list = el('div', { class: 'list', role: 'list', 'aria-label': S.list })
  view.universe.roles.forEach((role, index) => {
    list.append(el('div', { class: `list-role ${roleClass(index)}` }, role.label ?? U.unnamedRole))
    for (const profile of role.profiles) {
      const row = button(
        '',
        () => {
          select(state.selected === profile.id ? null : profile.id)
          render()
        },
        `list-row${state.selected === profile.id ? ' selected' : ''}`
      )
      row.setAttribute('role', 'listitem')
      row.append(
        el('span', { class: 'list-name' }, profile.name),
        el('span', { class: 'muted' }, weightText(profile))
      )
      list.append(row)
    }
  })
  return list
}

function startResult(profileId: string): HTMLElement | null {
  const { start } = state
  if (start.status === 'started' && start.profileId === profileId) {
    return el('p', { class: 'note success' }, U.start.started)
  }
  if (start.status !== 'failed' || start.profileId !== profileId) {
    return null
  }
  const { answer } = start
  const text =
    answer.code === 'runtime_failed'
      ? U.start.runtime[answer.error.kind]
      : answer.code === 'preflight_failed' && answer.findings?.length
        ? U.start.preflightFailed
        : answer.message || U.start.runtime.failed
  const findings = 'findings' in answer ? (answer.findings ?? []) : []
  return el(
    'div',
    { class: 'note danger' },
    el('strong', {}, U.start.failedTitle),
    el('p', {}, text),
    findings.length > 0 ? el('p', { class: 'muted' }, U.start.findings) : null,
    ...findings.map((finding) => el('p', { class: 'small' }, findingText(finding)))
  )
}

export function card(
  view: UniverseView,
  profile: UniverseProfile,
  role: UniverseRole
): HTMLElement {
  const decision = decideProfileStart({
    entry: { accountLinked: profile.accountLinked },
    expectedDigest: profile.digest,
    currentDigest: profile.digest,
    host: view.workspace.host
  })
  const starting = state.start.status === 'starting' && state.start.profileId === profile.id
  const origin = profile.accountLinked ? U.badge.account : U.badge[profile.origin]
  const plugins = el('ul', { class: 'plugins' })
  if (profile.plugins.length === 0) {
    plugins.append(
      el(
        'li',
        { class: 'muted' },
        profile.implicitPlugins ? U.card.implicitPlugins : U.card.noPlugins
      )
    )
  }
  for (const plugin of profile.plugins) {
    plugins.append(el('li', {}, satelliteTitle({ kind: 'plugin', plugin, r: 0, x: 0, y: 0 })))
  }
  if (profile.mcp && profile.mcp.count > 0) {
    plugins.append(
      el(
        'li',
        { class: 'warning-text' },
        U.card.mcpEstimated(profile.mcp.count, formatTokens(profile.mcp.tokens, locale()))
      )
    )
  }
  return el(
    'section',
    {
      class: `card ${roleClass(view.universe.roles.indexOf(role))}`,
      'aria-label': profile.name
    },
    el(
      'div',
      { class: 'card-head' },
      el('h2', {}, profile.name),
      el('span', { class: 'badge' }, origin),
      button(
        S.card.close,
        () => {
          select(null)
          render()
        },
        'ghost'
      )
    ),
    el(
      'p',
      { class: 'muted small' },
      `${S.card.role}: ${role.label ?? U.unnamedRole} · ${weightText(profile)}`
    ),
    profile.description ? el('p', {}, profile.description) : null,
    button(
      starting ? U.start.starting : U.start.button(view.workspace.label ?? '…'),
      () => void startProfile(profile),
      'primary',
      decision.kind === 'refuse' || state.start.status === 'starting'
    ),
    decision.kind === 'refuse'
      ? el('p', { class: 'warning-text small' }, U.start.refused[decision.code])
      : null,
    startResult(profile.id),
    button(
      profile.editable ? U.editor.open : U.editor.view,
      () => void openInEditor(profile.id),
      'outline'
    ),
    state.editorHint?.profileId === profile.id && !state.editorHint.opened
      ? el('p', { class: 'muted small' }, U.editor.hint)
      : null,
    el('h3', {}, U.card.brings),
    plugins
  )
}
