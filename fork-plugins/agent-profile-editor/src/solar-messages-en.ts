// English texts only the solar-system panel shows. Everything it shares with the area map (start,
// badges, card labels) comes from the universe catalogs, so both panels say the same thing the same
// way. solar-catalogs.ts picks this catalog or solar-messages-de.ts by `window.orca.locale`.
import { plural } from './locale'

export const SOLAR_EN = {
  title: 'Profile solar system',
  svgLabel: 'Profile solar system: roles as sectors, profiles as planets, plugins as satellites',
  sun: {
    profiles: (n: number) => `${n} ${plural(n, 'profile', 'profiles')}`,
    hint: 'Pick a planet'
  },
  planetLabel: (name: string, role: string, weight: string) => `${name}, ${role}, ${weight}`,
  satellites: {
    more: (n: number) => `+${n} more`
  },
  legend: {
    title: 'How to read it',
    area: 'Planet and satellite area is context weight.',
    roles: 'Each role is a coloured sector around the sun.',
    shared: 'Ringed satellite: a plugin shared by two or more profiles.',
    synced:
      'Grey satellite: synced by your organization; a profile with a plugin list loads it only when it names it, a required one always.',
    mcp: 'Amber satellite: MCP servers, a flat estimate.',
    pending: 'Dashed satellite: still measuring or not measured.'
  },
  list: 'Profiles',
  card: {
    close: 'Close',
    role: 'Role'
  },
  noFrame: 'This panel needs the Orca desktop app.'
}

export type SolarMessages = typeof SOLAR_EN
