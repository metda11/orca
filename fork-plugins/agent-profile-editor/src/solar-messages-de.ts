// German texts of the solar-system panel (same shape as solar-messages-en.ts), with the terms of
// docs/agent-profiles.md (satellites are "Monde") and of universe-messages-de.ts.
import { plural } from './locale'
import type { SolarMessages } from './solar-messages-en'

export const SOLAR_DE: SolarMessages = {
  title: 'Profil-Sonnensystem',
  svgLabel: 'Profil-Sonnensystem: Rollen als Sektoren, Profile als Planeten, Plugins als Monde',
  sun: {
    profiles: (n: number) => `${n} ${plural(n, 'Profil', 'Profile')}`,
    hint: 'Planet auswählen'
  },
  planetLabel: (name: string, role: string, weight: string) => `${name}, ${role}, ${weight}`,
  satellites: {
    more: (n: number) => `+${n} weitere`
  },
  legend: {
    title: 'So liest du die Grafik',
    area: 'Die Fläche von Planet und Mond ist das Kontextgewicht.',
    roles: 'Jede Rolle ist ein farbiger Sektor um die Sonne.',
    shared: 'Mond mit Ring: ein Plugin, das zwei oder mehr Profile teilen.',
    synced:
      'Grauer Mond: von deiner Organisation synchronisiert; ein Profil mit Plugin-Liste lädt es nur, wenn es das Plugin nennt, ein Pflicht-Plugin immer.',
    mcp: 'Bernsteinfarbener Mond: MCP-Server, ein Pauschalwert.',
    pending: 'Gestrichelter Mond: wird noch gemessen oder ist nicht gemessen.'
  },
  list: 'Profile',
  card: {
    close: 'Schließen',
    role: 'Rolle'
  },
  noFrame: 'Dieses Panel braucht die Orca-Desktop-App.'
}
