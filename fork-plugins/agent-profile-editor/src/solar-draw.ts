// The SVG of the solar-system panel, from the pure layout in profile-solar-layout.ts.
import {
  layoutSolarSystem,
  type SolarLayout,
  type SolarPlanet,
  type SolarSatellite
} from '../../../src/shared/agent-profile/universe/profile-solar-layout'
import type { UniverseProfile } from '../../../src/shared/agent-profile/universe/profile-universe'
import type { UniverseView } from '../../../src/shared/agent-profile/universe/universe-view'
import { S } from './solar-messages'
import { roleClass, shorten, svg } from './solar-dom'
import { locale, profiles, render, select, state, weightText } from './solar-store'
import { formatTokens, U } from './universe-messages'

const LABEL_CHARS = 14

function satelliteClass(satellite: SolarSatellite): string {
  if (satellite.kind === 'mcp') {
    return 'sat sat-mcp'
  }
  if (satellite.kind === 'more') {
    return 'sat sat-more'
  }
  const { plugin } = satellite
  if (plugin.state === 'pending') {
    return 'sat sat-pending'
  }
  if (plugin.state === 'failed' || plugin.state === 'unmeasurable') {
    return 'sat sat-failed'
  }
  if (plugin.synced) {
    return 'sat sat-synced'
  }
  return plugin.shared ? 'sat sat-shared' : 'sat'
}

export function satelliteTitle(satellite: SolarSatellite): string {
  if (satellite.kind === 'more') {
    return S.satellites.more(satellite.count)
  }
  if (satellite.kind === 'mcp') {
    return U.card.mcpEstimated(satellite.count, formatTokens(satellite.tokens, locale()))
  }
  const { plugin } = satellite
  const parts = [plugin.name]
  if (plugin.tokens !== null) {
    parts.push(U.tokens(formatTokens(plugin.tokens, locale())))
  } else if (plugin.state === 'pending') {
    parts.push(U.badge.measuring)
  } else if (plugin.state !== 'unknown') {
    parts.push(U.badge.failed)
  }
  if (plugin.synced) {
    parts.push(U.badge.synced)
  } else if (plugin.shared) {
    parts.push(U.badge.shared(plugin.sharedCount))
  }
  return parts.join(' · ')
}

function drawPlanet(
  planet: SolarPlanet,
  roleIndex: number,
  profile: UniverseProfile,
  roleName: string,
  layout: SolarLayout
): SVGElement {
  const group = svg('g', {
    class: `planet ${roleClass(roleIndex)}${state.selected === planet.profileId ? ' selected' : ''}`,
    tabindex: 0,
    role: 'button',
    'aria-label': S.planetLabel(planet.name, roleName, weightText(profile))
  })
  for (const satellite of planet.satellites) {
    group.append(
      svg('line', {
        class: 'tether',
        x1: planet.x,
        y1: planet.y,
        x2: satellite.x,
        y2: satellite.y
      })
    )
  }
  const body = svg('circle', { class: 'body', cx: planet.x, cy: planet.y, r: planet.r })
  const title = svg('title')
  title.textContent = `${planet.name} · ${weightText(profile)}`
  body.append(title)
  group.append(body)
  for (const satellite of planet.satellites) {
    const dot = svg('circle', {
      class: satelliteClass(satellite),
      cx: satellite.x,
      cy: satellite.y,
      r: satellite.r
    })
    const tip = svg('title')
    tip.textContent = satelliteTitle(satellite)
    dot.append(tip)
    group.append(dot)
  }
  if (layout.showLabels) {
    const label = svg('text', {
      class: 'label',
      x: planet.label.x,
      y: planet.label.y,
      'text-anchor': 'middle',
      'dominant-baseline': 'hanging'
    })
    label.textContent = shorten(planet.name, LABEL_CHARS)
    group.append(label)
  }
  const choose = () => {
    select(state.selected === planet.profileId ? null : planet.profileId)
    render()
  }
  group.addEventListener('click', choose)
  group.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      choose()
    }
  })
  const hover = (id: string | null) => () => {
    state.hovered = id
    updateSun()
  }
  group.addEventListener('mouseenter', hover(planet.profileId))
  group.addEventListener('mouseleave', hover(null))
  group.addEventListener('focus', hover(planet.profileId))
  group.addEventListener('blur', hover(null))
  return group
}

let sunText: { name: SVGElement; weight: SVGElement } | null = null

/** The sun names the planet under the pointer or focus, else the selected one, else the count. */
function updateSun(): void {
  if (!sunText || state.load.status !== 'ready') {
    return
  }
  const all = profiles(state.load.view)
  const id = state.hovered ?? state.selected
  const found = all.find(({ profile }) => profile.id === id)
  if (found) {
    sunText.name.textContent = shorten(found.profile.name, 12)
    sunText.weight.textContent = weightText(found.profile)
  } else {
    sunText.name.textContent = S.sun.profiles(all.length)
    sunText.weight.textContent = all.length > 0 ? S.sun.hint : ''
  }
}

export function drawSystem(view: UniverseView): SVGElement {
  const layout = layoutSolarSystem(view.universe)
  const root = svg('svg', {
    viewBox: `0 0 ${layout.size} ${layout.size}`,
    role: 'group',
    'aria-label': S.svgLabel,
    class: 'system'
  })
  for (const orbit of layout.orbits) {
    root.append(
      svg('circle', { class: 'orbit', cx: layout.center.x, cy: layout.center.y, r: orbit })
    )
  }
  for (const divider of layout.dividers) {
    root.append(
      svg('line', {
        class: 'divider',
        x1: divider.from.x,
        y1: divider.from.y,
        x2: divider.to.x,
        y2: divider.to.y
      })
    )
  }
  for (const role of layout.roles) {
    const arc = svg('path', { class: `role-arc ${roleClass(role.index)}`, d: role.arc })
    const tip = svg('title')
    tip.textContent = role.label ?? U.unnamedRole
    arc.append(tip)
    root.append(arc)
  }
  root.append(
    svg('circle', { class: 'sun', cx: layout.center.x, cy: layout.center.y, r: layout.sunRadius })
  )
  const name = svg('text', {
    class: 'sun-name',
    x: layout.center.x,
    y: layout.center.y - 4,
    'text-anchor': 'middle'
  })
  const weight = svg('text', {
    class: 'sun-weight',
    x: layout.center.x,
    y: layout.center.y + 26,
    'text-anchor': 'middle'
  })
  sunText = { name, weight }
  const byId = new Map(profiles(view).map((item) => [item.profile.id, item]))
  for (const role of layout.roles) {
    for (const planet of role.planets) {
      const item = byId.get(planet.profileId)
      if (item) {
        root.append(
          drawPlanet(planet, role.index, item.profile, role.label ?? U.unnamedRole, layout)
        )
      }
    }
  }
  // Drawn last so the name over the sun stays readable above the tethers.
  root.append(name, weight)
  updateSun()
  return root
}
