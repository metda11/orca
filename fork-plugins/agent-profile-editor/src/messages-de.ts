// German texts of the editor panel (same shape as messages-en.ts). Terms follow Orca's German
// glossary (config/i18n-german.md): Arbeitsbereich, Standard, Konto, Token, du.
import { plural } from './locale'
import type { Messages } from './messages-en'

export const MESSAGES_DE: Messages = {
  title: 'Agent-Profile',
  loading: 'Profile werden geladen…',
  retry: 'Erneut versuchen',
  noProfiles: 'Noch keine Profile',
  noProfilesHint: 'Lege eines an, um festzulegen, was Claude beim Start lädt.',
  profileLabel: 'Profil',
  newProfile: 'Neu',
  copyProfile: 'Kopieren',
  copyToEdit: 'Zum Bearbeiten kopieren',
  newProfileName: 'Neues Profil',
  groups: { local: 'Lokal', default: 'Standard', central: 'Zentral' },
  badges: { local: 'Lokal', default: 'Standard', central: 'Zentral', account: 'Konto' },
  copyOnly: {
    central: 'Ein zentrales Profil teilt dein Team, es lässt sich hier nicht ändern.',
    default: 'Ein Standardprofil bleibt wie ausgeliefert. Kopiere es, um es zu ändern.',
    account:
      'Dieses Profil ist mit einem Claude-Konto verknüpft. Eine Kopie verliert die Verknüpfung.'
  },
  readOnlyTitle: 'Schreibgeschützt',
  reset: {
    outdatedTitle: 'Neuere Vorlage verfügbar',
    outdated:
      'Dieses Standardprofil ist eine ältere Kopie seiner Vorlage. Setze es zurück, um die aktuelle zu erhalten.',
    editedTitle: 'Geändertes Standardprofil',
    edited: (backupId: string) =>
      `Dieses Standardprofil weicht von seiner Vorlage ab. Beim Zurücksetzen bleibt deine Fassung als lokales Profil „${backupId}“ erhalten.`,
    button: 'Auf Vorlage zurücksetzen',
    resetting: 'Wird zurückgesetzt…',
    done: 'Auf die aktuelle Vorlage zurückgesetzt.',
    doneWithBackup: (backupId: string) =>
      `Auf die aktuelle Vorlage zurückgesetzt. Deine Fassung ist als „${backupId}“ erhalten.`,
    failureTitle: 'Nicht zurückgesetzt',
    reasons: {
      unknown_default: 'Orca hat keine Vorlage für dieses Profil.',
      shadowed_by_central: 'Ein zentrales Profil mit dieser ID verdeckt das Standardprofil.',
      unavailable: 'Dieses Orca kann keine Profile speichern.'
    }
  },
  fields: {
    id: 'ID',
    idHint: 'Buchstaben, Ziffern, Bindestrich und Unterstrich, bis zu 64 Zeichen.',
    idInvalid: 'Nur Buchstaben, Ziffern, Bindestrich und Unterstrich verwenden (1 bis 64 Zeichen).',
    idTaken: 'Diese ID verwendet bereits ein anderes Profil.',
    name: 'Name',
    nameRequired: 'Ein Name ist erforderlich.',
    group: 'Gruppe',
    description: 'Beschreibung',
    permissionsNote: 'Hinweis zu Berechtigungen'
  },
  unchangedNote: 'Modell, Berechtigungen und System-Prompt bleiben unverändert.',
  weight: {
    title: 'Kontextgewicht',
    total: 'Gesamtgewicht',
    measured: 'Gemessen (Plugins)',
    estimated: 'Geschätzt (MCP, etwa 3.000 je Server)',
    atLeast: 'mindestens',
    measuring: (n: number) => `${n} ${plural(n, 'Plugin wird', 'Plugins werden')} gemessen`,
    failed: (n: number) =>
      `${n} ${plural(n, 'Messung ist', 'Messungen sind')} fehlgeschlagen und nicht mitgezählt`,
    unknown: (n: number) =>
      `${n} ${plural(n, 'Plugin ist', 'Plugins sind')} nicht installiert und nicht mitgezählt`,
    dirs: (n: number) =>
      `${n} ${plural(n, 'Plugin-Ordner lässt', 'Plugin-Ordner lassen')} sich nicht messen und ${plural(n, 'ist', 'sind')} nicht mitgezählt`,
    unavailableTitle: 'Gewichte nicht verfügbar',
    unavailable: {
      runtime_unavailable: 'Orca war nicht erreichbar, daher werden keine Gewichte angezeigt.',
      refused: 'Orca hat das Lesen der Gewichte abgelehnt.',
      timeout: 'Das Lesen der Gewichte hat zu lange gedauert.',
      too_large: 'Die Antwort mit den Gewichten war zu groß.',
      failed: 'Die Gewichte konnten nicht gelesen werden.'
    },
    accountOnly: {
      ssh: 'Dieser Arbeitsbereich läuft auf einem SSH-Host: Nur die Plugins deines Kontos werden gewogen.',
      runtime:
        'Dieser Arbeitsbereich läuft auf einem anderen Host: Nur die Plugins deines Kontos werden gewogen.',
      wsl: 'Dieser Arbeitsbereich liegt in WSL: Nur die Plugins deines Kontos werden gewogen.',
      'no-workspace':
        'Kein Arbeitsbereich ist geöffnet: Nur die Plugins deines Kontos werden gewogen.'
    },
    mcpJsonNote: 'Die .mcp.json des Arbeitsbereichs wird nicht berücksichtigt.'
  },
  plugins: {
    title: 'Plugins',
    mode: { default: 'Claude-Standard', custom: 'Eigene Auswahl' },
    backToDefault: 'Zurück zum Claude-Standard',
    firstSwitchNote:
      'Ein geschaltetes Plugin macht aus dem Claude-Standard eine feste Liste: Später installierte Plugins bleiben für dieses Profil aus.',
    organization: 'Organisation – lädt immer',
    notInstalled: 'Nicht installiert',
    empty: 'Keine Plugins installiert.',
    switchLabel: (name: string) => `Plugin ${name}`
  },
  delta: {
    measured: (formatted: string) => `+${formatted} gemessen`,
    estimated: (formatted: string) => `+~${formatted} MCP geschätzt`,
    measuring: 'wird gemessen…',
    failed: 'Messung fehlgeschlagen',
    none: '–'
  },
  mcp: {
    title: 'MCP-Server',
    strictLabel: 'Nur Profil-Server laden',
    strictHint:
      'Aus: Claude lädt die Server deiner Plugins und des Arbeitsbereichs. An: nur die hier aufgeführten Server.',
    strictSaves: (formatted: string) => `Spart ~${formatted} geschätzt`,
    strictCosts: (formatted: string) => `Kostet ~${formatted} geschätzt`,
    noProfileServers:
      'Dieses Profil hat keine eigenen MCP-Server. Neue Server-Konfigurationen anzulegen gehört nicht zu diesem Editor.',
    fromPlugin: 'aus einem Plugin',
    fromWorkspace: 'aus dem Arbeitsbereich',
    notLoaded: 'nicht geladen',
    readOnlyNote:
      'Server aus Plugins und dem Arbeitsbereich folgen den Plugin-Schaltern und lassen sich nicht einzeln schalten.',
    switchLabel: (name: string) => `MCP-Server ${name}`
  },
  tip: {
    badge: (runs: number) => `Keine Nutzung in ${runs} Läufen erkannt`,
    text: (runs: number) =>
      `Kein Skill-, Agent- oder MCP-Aufruf in den letzten ${runs} Läufen erkannt`
  },
  save: {
    save: 'Speichern',
    create: 'Profil anlegen',
    saving: 'Wird gespeichert…',
    discard: 'Änderungen verwerfen',
    saved: 'Gespeichert. Im Start-Picker auswählbar.',
    confirmDiscardTitle: 'Ungespeicherte Änderungen verwerfen?',
    confirmDiscard: 'Verwerfen',
    keepEditing: 'Weiter bearbeiten',
    restored: 'Ungespeicherter Entwurf wiederhergestellt.',
    changedTitle: 'Inzwischen geändert',
    changed: 'Dieses Profil wurde geändert, nachdem du mit dem Bearbeiten begonnen hast.',
    reload: 'Neu laden',
    saveAsCopy: 'Als Kopie speichern',
    gone: 'Das bearbeitete Profil gibt es nicht mehr. Der Entwurf wurde verworfen.',
    failureTitle: 'Nicht gespeichert',
    reasons: {
      invalid_profile: 'Das Profil ist ungültig. Name und ID prüfen.',
      account_profile:
        'Ein mit einem Claude-Konto verknüpftes Profil lässt sich hier nicht ändern. Kopiere es stattdessen.',
      default_read_only: 'Ein Standardprofil lässt sich nicht ändern. Kopiere es stattdessen.',
      reserved_default_id: 'Diese ID gehört zu einem Standardprofil.',
      central_id: 'Ein zentrales Profil verwendet diese ID bereits.',
      id_taken: 'Diese ID verwendet bereits ein anderes Profil.',
      not_found: 'Das Profil gibt es nicht mehr.',
      conflict: 'Das Profil wurde geändert, nachdem du mit dem Bearbeiten begonnen hast.',
      unknown_mcp_server: 'Ein MCP-Server dieses Profils wurde nicht gefunden.',
      unavailable: 'Dieses Orca kann keine Profile speichern.'
    },
    requestFailed: {
      runtime_unavailable: 'Orca war nicht erreichbar.',
      refused: 'Orca hat die Anfrage abgelehnt.',
      timeout: 'Orca hat zu lange für die Antwort gebraucht.',
      too_large: 'Die Anfrage war zu groß.',
      failed: 'Die Anfrage ist fehlgeschlagen.'
    }
  },
  loadFailed: {
    runtime_unavailable: 'Orca war nicht erreichbar. Läuft die App?',
    refused: 'Orca hat das Auflisten der Profile abgelehnt.',
    timeout: 'Orca hat zu lange für die Antwort gebraucht.',
    too_large: 'Die Profilliste war zu groß.',
    failed: 'Die Profile konnten nicht geladen werden.'
  },
  tipsBasis:
    'Tipps stammen aus deinen letzten Läufen. Erkannt werden Skills, Subagenten und MCP-Aufrufe, Slash-Befehle und Hooks nicht.',
  usageUnavailable:
    'Nutzungstipps sind nicht verfügbar: Die Nutzungserfassung ist aus oder hat noch keine Läufe.'
}
