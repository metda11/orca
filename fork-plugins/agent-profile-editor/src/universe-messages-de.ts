// German texts of the universe panel (same shape as universe-messages-en.ts), with the editor's terms
// (messages-de.ts).
import { plural } from './locale'
import type { UniverseMessages } from './universe-messages-en'

export const UNIVERSE_DE: UniverseMessages = {
  title: 'Profil-Universum',
  loading: 'Profilkarte wird geladen…',
  refresh: 'Aktualisieren',
  retry: 'Erneut versuchen',
  methodMissing:
    'Dieses Orca unterstützt die Profilkarte nicht. Dafür ist der INNONAV-Fork von Orca nötig (Start und Gewichte kommen von ihm).',
  empty: {
    title: 'Noch keine Profile',
    description: 'Lege im Editor ein Profil an, dann erscheint es hier.'
  },
  unnamedRole: 'Ohne Gruppe',
  tokens: (formatted: string) => `${formatted} Token`,
  atLeast: 'mindestens',
  more: {
    profiles: (n: number) =>
      `+${n} ${plural(n, 'weiteres Profil', 'weitere Profile')} in der Tabelle`,
    plugins: (n: number) => `+${n}`
  },
  unknownWeight: 'Gewicht unbekannt',
  mapLabel: 'Profilkarte: Fläche ist Kontextgewicht',
  tableLabel: 'Profile',
  columns: {
    profile: 'Profil',
    role: 'Rolle',
    weight: 'Gewicht',
    plugins: 'Plugins'
  },
  legend: {
    title: 'So liest du die Karte',
    area: 'Fläche ist Kontextgewicht: erst Rollen, dann Profile, dann Plugins.',
    shared: { term: 'Geteiltes Plugin', text: 'von zwei oder mehr Profilen geladen.' },
    synced: {
      term: 'Synchronisiert',
      text: 'von deiner Organisation; ein Profil mit Plugin-Liste lädt es nur, wenn es das Plugin nennt, ein Pflicht-Plugin immer.'
    },
    mcp: { term: 'MCP-Server', text: 'ein Pauschalwert, keine Messung.' },
    pending: 'Wird gemessen: als schmale Kachel, bis die Zahl da ist.'
  },
  badge: {
    shared: (count: number) => `geteilt ×${count}`,
    synced: 'synchronisiert',
    mcp: 'MCP geschätzt',
    measuring: 'wird gemessen',
    failed: 'nicht gemessen',
    central: 'Zentral',
    default: 'Standard',
    local: 'Lokal',
    account: 'Konto'
  },
  weights: {
    workspaceMissing:
      'Kein Arbeitsbereich ist geöffnet: Nur die Plugins deines Kontos werden gewogen.',
    unavailable: 'Es werden keine Gewichte angezeigt, daher sind alle Flächen gleich groß.'
  },
  card: {
    back: 'Zurück zur Karte',
    brings: 'Plugins, die es lädt',
    noPlugins: 'Es lädt keine Plugins.',
    implicitPlugins:
      'Lädt, was in deinem Konto aktiviert ist. Den Editor öffnen, um die Liste zu sehen.',
    switchesOff: 'Schaltet ab',
    nothingOff: 'Nichts',
    mcpEstimated: (count: number, formatted: string) =>
      `${count} MCP-Server, etwa ${formatted} Token (geschätzt)`,
    weight: 'Gewicht',
    measured: 'Gemessen (Plugins)',
    estimated: 'Geschätzt (MCP)',
    model: 'Modell',
    permissions: 'Berechtigungen',
    permissionsFromOrca: 'Orca-Einstellung',
    toolsAllowed: (n: number) => `${n} erlaubt`,
    toolsDenied: (n: number) => `${n} gesperrt`,
    unmeasured: (n: number) =>
      `${n} ${plural(n, 'Plugin ist', 'Plugins sind')} nicht gemessen und nicht mitgezählt`,
    unknown: (n: number) =>
      `${n} ${plural(n, 'Plugin ist', 'Plugins sind')} nicht installiert und nicht mitgezählt`,
    dirs: (n: number) =>
      `${n} ${plural(n, 'Plugin-Ordner lässt', 'Plugin-Ordner lassen')} sich nicht messen und ${plural(n, 'ist', 'sind')} nicht mitgezählt`,
    sharedWith: (n: number) => `auch in ${n} ${plural(n, 'anderen Profil', 'anderen Profilen')}`
  },
  editor: {
    open: 'Im Editor öffnen',
    view: 'Im Editor ansehen',
    // The panel title comes from the manifest, which has no translations: keep its English name.
    hint: 'Das Panel „Agent profiles“ in der rechten Seitenleiste öffnen, um dieses Profil zu bearbeiten.'
  },
  start: {
    button: (workspace: string) => `In ${workspace} starten`,
    starting: 'Wird gestartet…',
    started: 'Gestartet. Das Claude-Terminal ist im Arbeitsbereich geöffnet.',
    failedTitle: 'Nicht gestartet',
    findings: 'Die Vorabprüfung hat gefunden:',
    preflightFailed: 'Das Profil hat die Prüfung auf diesem Computer nicht bestanden.',
    agentUnsupported: 'Profile gelten nur für Claude.',
    idInvalid: 'Die Profil-ID ist ungültig.',
    // The detail is Orca's own error text, which has no translation.
    launchFailed: (detail: string) => `Der Start ist fehlgeschlagen: ${detail}`,
    workspaceChanged:
      'Inzwischen ist ein anderer Arbeitsbereich im Fokus. Die Karte wird für ihn neu gezeichnet; danach erneut starten.',
    inProgress: 'Dieses Profil wird bereits gestartet.',
    refused: {
      no_workspace: 'Öffne einen Arbeitsbereich, um ein Profil darin zu starten.',
      unknown: 'Das Profil gibt es nicht mehr.',
      stale:
        'Das Profil wurde geändert, seit die Karte gezeichnet wurde. Die Karte wird neu geladen.',
      host_unsupported:
        'Profile starten nur auf diesem Computer, nicht auf einem entfernten Host, in WSL oder im Web-Client.',
      account_unsupported: 'Ein mit einem Claude-Konto verknüpftes Profil kann noch nicht starten.'
    },
    runtime: {
      runtime_unavailable: 'Orca war nicht erreichbar.',
      refused: 'Orca hat den Start abgelehnt.',
      timeout: 'Orca hat zu lange gebraucht, um das Profil zu starten.',
      too_large: 'Die Antwort war zu groß.',
      failed: 'Der Start ist fehlgeschlagen.'
    }
  },
  preflight: {
    checking: 'Das Profil wird auf diesem Computer geprüft…',
    blockedTitle: 'Start ist gesperrt',
    blocked: 'Behebe das zuerst auf diesem Computer und prüfe dann erneut:',
    recheck: 'Erneut prüfen',
    warningsTitle: 'Startet mit Warnungen',
    unavailable: 'Das Profil konnte nicht vorab geprüft werden. Der Start prüft es.'
  },
  finding: {
    plugin_missing: (subject: string) => `Plugin ${subject} ist hier nicht installiert.`,
    plugin_folder_missing: (subject: string) =>
      `Plugin ${subject} ist installiert, aber sein Ordner fehlt auf der Festplatte.`,
    plugin_dir_missing: (subject: string) => `Plugin-Ordner ${subject} existiert nicht.`,
    mcp_server_invalid: (_subject: string, server: string) =>
      `MCP-Server ${server} hat weder einen Befehl noch eine URL.`,
    mcp_env_unset: (subject: string, server: string) =>
      `MCP-Server ${server} liest die Variable ${subject}, die in Orcas Umgebung nicht gesetzt ist.`,
    mcp_script_missing: (subject: string, server: string) =>
      `MCP-Server ${server} startet ${subject}, aber die Datei existiert nicht.`,
    mcp_tool_server_unknown: (subject: string, server: string) =>
      `Tool ${subject} nennt MCP-Server ${server}, der nirgends definiert ist, wo dieser Start nachsieht.`,
    mcp_tool_out_of_scope: (subject: string, server: string) =>
      `Tool ${subject} nennt MCP-Server ${server}, den der strikte MCP-Umfang dieses Profils nicht lädt.`,
    agent_unknown: (subject: string) =>
      `--agent ${subject} nennt keinen Agenten, den dieser Start laden kann.`,
    sideload_disabled: (_subject: string, _server: string, flags: string) =>
      `Die verwalteten Einstellungen deiner Organisation (disableSideloadFlags) lassen Claude ${flags} verwerfen.`
  },
  central: {
    title: 'Zentraler Profilordner',
    unreadable: (path: string) =>
      `Der Ordner kann nicht gelesen werden: ${path}. Seine Profile fehlen in der Karte.`,
    writable: (path: string) =>
      `Andere Benutzer können in ${path} schreiben und damit diese Profile ändern.`,
    invalid: (file: string) => `${file} ist kein gültiges Profil und wird ausgelassen.`,
    duplicate: (file: string, id: string) =>
      `${file} wiederholt die Profil-ID "${id}" und wird ausgelassen.`
  },
  loadFailed: {
    runtime_unavailable: 'Orca war nicht erreichbar. Läuft die App?',
    refused: 'Orca hat das Lesen der Profile abgelehnt.',
    timeout: 'Orca hat zu lange für die Antwort gebraucht.',
    too_large: 'Die Profilliste war zu groß.',
    failed: 'Die Profile konnten nicht geladen werden.'
  }
}
