// Built from src/universe-panel.tsx by build.mjs. Do not edit.

// fork-plugins/agent-profile-editor/src/orca-api.ts
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  EmptyState,
  env,
  Field,
  Heading,
  Input,
  KeyValue,
  List,
  ListItem,
  on,
  plugin,
  Progress,
  read,
  Row,
  Select,
  Separator,
  set,
  Spinner,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  update
} from "orca";

// src/shared/agent-profile/universe/profile-universe-layout.ts
var WHOLE = 100;
function allocateWholePercents(weights, options = {}) {
  const count = weights.length;
  if (count === 0) {
    return [];
  }
  const min = count * (options.min ?? 1) <= WHOLE ? options.min ?? 1 : 0;
  const raw = weights.map((weight) => weight !== null && weight > 0 ? weight : 0);
  const result = Array.from({ length: count }, () => 0);
  const fixed = /* @__PURE__ */ new Set();
  for (; ; ) {
    const free = raw.map((_, index) => index).filter((index) => !fixed.has(index));
    if (free.length === 0) {
      break;
    }
    const remaining = WHOLE - fixed.size * min;
    const total = free.reduce((sum, index) => sum + raw[index], 0);
    const share = (index) => total > 0 ? remaining * raw[index] / total : remaining / free.length;
    const below = free.filter((index) => share(index) < min);
    if (below.length > 0) {
      for (const index of below) {
        fixed.add(index);
        result[index] = min;
      }
      continue;
    }
    const floors = free.map((index) => Math.floor(share(index)));
    let left = remaining - floors.reduce((sum, value) => sum + value, 0);
    const byRemainder = free.map((index, position) => ({ index, position, rest: share(index) - floors[position] })).sort((a, b) => b.rest - a.rest || a.index - b.index);
    free.forEach((index, position) => {
      result[index] = floors[position];
    });
    for (const { index } of byRemainder) {
      if (left <= 0) {
        break;
      }
      result[index] += 1;
      left -= 1;
    }
    break;
  }
  return result;
}
var MAX_PROFILES_PER_ROW = 4;
var NODE_BUDGET = 4e3;
var CAP_STEPS = [
  { profilesPerRole: 12, plugins: 8 },
  { profilesPerRole: 12, plugins: 3 },
  { profilesPerRole: 8, plugins: 0 },
  { profilesPerRole: 4, plugins: 0 }
];
function labelModeOf(areaShare) {
  if (areaShare >= 0.025) {
    return "full";
  }
  return areaShare >= 8e-3 ? "compact" : "none";
}
var ROLE_CHROME_PX = 32;
var GAP_PX = 4;
var PROFILE_CHROME_PX = 60;
var MIN_LABEL_HEIGHT_PX = 18;
function pluginLabelOf(areaShare, heightPx) {
  return heightPx < MIN_LABEL_HEIGHT_PX ? "none" : labelModeOf(areaShare);
}
var NODES_PER_ROLE = 3;
var NODES_PER_ROW = 1;
var NODES_PER_PROFILE = 4;
var NODES_PER_TILE = 2;
function chunk(items, perRow) {
  const rows = [];
  for (let index = 0; index < items.length; index += perRow) {
    rows.push(items.slice(index, index + perRow));
  }
  return rows;
}
function rowsOf(profiles) {
  const rowCount = Math.max(1, Math.ceil(profiles.length / MAX_PROFILES_PER_ROW));
  return chunk(profiles, Math.max(1, Math.ceil(profiles.length / rowCount)));
}
function layoutWithCaps(universe, caps) {
  const { weighed } = universe;
  let nodeCount = 0;
  const shown = universe.roles.map((role) => {
    const profiles = role.profiles.slice(0, caps.profilesPerRole);
    return { role, profiles, rows: rowsOf(profiles) };
  });
  const weightOf = (tokens) => weighed ? tokens : null;
  const roleShares = allocateWholePercents(
    shown.map(
      ({ profiles }) => weighed ? profiles.reduce((sum, profile) => sum + (profile.tokens?.total ?? 0), 0) : null
    )
  );
  const rowTotal = shown.reduce((sum, { rows }) => sum + rows.length, 0);
  const heightPx = Math.min(960, Math.max(320, 140 + 90 * rowTotal + 40 * shown.length));
  const rolesPx = heightPx - GAP_PX * Math.max(0, shown.length - 1);
  const roles = shown.map(({ role, profiles, rows }, roleIndex) => {
    const roleShare = roleShares[roleIndex] / WHOLE;
    const rowsPx = Math.max(
      0,
      rolesPx * roleShare - ROLE_CHROME_PX - GAP_PX * Math.max(0, rows.length - 1)
    );
    const rowHeights = allocateWholePercents(
      rows.map(
        (row) => weighed ? row.reduce((sum, profile) => sum + (profile.tokens?.total ?? 0), 0) : null
      )
    );
    nodeCount += NODES_PER_ROLE;
    return {
      key: role.key,
      label: role.label,
      heightPct: roleShares[roleIndex],
      hiddenProfiles: role.profiles.length - profiles.length,
      tokens: role.tokens,
      rows: rows.map((row, rowIndex) => {
        const widths = allocateWholePercents(
          row.map((profile) => weightOf(profile.tokens?.total ?? null))
        );
        nodeCount += NODES_PER_ROW;
        return {
          heightPct: rowHeights[rowIndex],
          profiles: row.map((profile, profileIndex) => {
            const profileShare = roleShare * (rowHeights[rowIndex] / WHOLE) * (widths[profileIndex] / WHOLE);
            const stackPx = Math.max(0, rowsPx * (rowHeights[rowIndex] / WHOLE) - PROFILE_CHROME_PX);
            nodeCount += NODES_PER_PROFILE;
            const sources = [];
            if (weighed) {
              for (const plugin2 of profile.plugins.slice(0, caps.plugins)) {
                sources.push({
                  weight: plugin2.tokens,
                  make: (heightPct, label) => ({ kind: "plugin", plugin: plugin2, heightPct, label })
                });
              }
              const hidden = profile.plugins.slice(caps.plugins);
              if (hidden.length > 0) {
                sources.push({
                  weight: hidden.reduce((sum, plugin2) => sum + (plugin2.tokens ?? 0), 0),
                  make: (heightPct, label) => ({
                    kind: "more",
                    count: hidden.length,
                    heightPct,
                    label
                  })
                });
              }
              const { mcp } = profile;
              if (mcp && mcp.count > 0 && caps.plugins > 0) {
                sources.push({
                  weight: mcp.tokens,
                  make: (heightPct, label) => ({
                    kind: "mcp",
                    count: mcp.count,
                    tokens: mcp.tokens,
                    heightPct,
                    label
                  })
                });
              }
            }
            const heights = allocateWholePercents(sources.map((source) => source.weight));
            nodeCount += sources.length * NODES_PER_TILE;
            return {
              profileId: profile.id,
              name: profile.name,
              widthPct: widths[profileIndex],
              label: labelModeOf(profileShare),
              hiddenPlugins: weighed ? Math.max(0, profile.plugins.length - caps.plugins) : 0,
              tiles: sources.map(
                (source, index) => source.make(
                  heights[index],
                  pluginLabelOf(
                    profileShare * (heights[index] / WHOLE),
                    stackPx * (heights[index] / WHOLE)
                  )
                )
              )
            };
          })
        };
      })
    };
  });
  return {
    heightPx,
    roles,
    nodeCount
  };
}
function layoutUniverse(universe) {
  let layout = layoutWithCaps(universe, CAP_STEPS[0]);
  for (const caps of CAP_STEPS.slice(1)) {
    if (layout.nodeCount <= NODE_BUDGET) {
      break;
    }
    layout = layoutWithCaps(universe, caps);
  }
  return layout;
}

// fork-plugins/agent-profile-editor/src/locale.ts
function catalogLocale(tag) {
  return typeof tag === "string" && /^de(?:[-_]|$)/i.test(tag) ? "de" : "en";
}
var plural = (count, one, many) => count === 1 ? one : many;
function localizedCatalog(catalogs, readLocale) {
  return new Proxy(catalogs.en, {
    get: (_target, key) => Reflect.get(catalogs[catalogLocale(readLocale())], key)
  });
}

// fork-plugins/agent-profile-editor/src/messages-de.ts
var MESSAGES_DE = {
  title: "Agent-Profile",
  loading: "Profile werden geladen\u2026",
  retry: "Erneut versuchen",
  noProfiles: "Noch keine Profile",
  noProfilesHint: "Lege eines an, um festzulegen, was Claude beim Start l\xE4dt.",
  profileLabel: "Profil",
  newProfile: "Neu",
  copyProfile: "Kopieren",
  copyToEdit: "Zum Bearbeiten kopieren",
  newProfileName: "Neues Profil",
  groups: { local: "Lokal", default: "Standard", central: "Zentral" },
  badges: { local: "Lokal", default: "Standard", central: "Zentral", account: "Konto" },
  copyOnly: {
    central: "Ein zentrales Profil teilt dein Team, es l\xE4sst sich hier nicht \xE4ndern.",
    default: "Ein Standardprofil bleibt wie ausgeliefert. Kopiere es, um es zu \xE4ndern.",
    account: "Dieses Profil ist mit einem Claude-Konto verkn\xFCpft. Eine Kopie verliert die Verkn\xFCpfung."
  },
  readOnlyTitle: "Schreibgesch\xFCtzt",
  reset: {
    outdatedTitle: "Neuere Vorlage verf\xFCgbar",
    outdated: "Dieses Standardprofil ist eine \xE4ltere Kopie seiner Vorlage. Setze es zur\xFCck, um die aktuelle zu erhalten.",
    editedTitle: "Ge\xE4ndertes Standardprofil",
    edited: (backupId) => `Dieses Standardprofil weicht von seiner Vorlage ab. Beim Zur\xFCcksetzen bleibt deine Fassung als lokales Profil \u201E${backupId}\u201C erhalten.`,
    button: "Auf Vorlage zur\xFCcksetzen",
    resetting: "Wird zur\xFCckgesetzt\u2026",
    done: "Auf die aktuelle Vorlage zur\xFCckgesetzt.",
    doneWithBackup: (backupId) => `Auf die aktuelle Vorlage zur\xFCckgesetzt. Deine Fassung ist als \u201E${backupId}\u201C erhalten.`,
    failureTitle: "Nicht zur\xFCckgesetzt",
    reasons: {
      unknown_default: "Orca hat keine Vorlage f\xFCr dieses Profil.",
      shadowed_by_central: "Ein zentrales Profil mit dieser ID verdeckt das Standardprofil.",
      unavailable: "Dieses Orca kann keine Profile speichern."
    }
  },
  fields: {
    id: "ID",
    idHint: "Buchstaben, Ziffern, Bindestrich und Unterstrich, bis zu 64 Zeichen.",
    idInvalid: "Nur Buchstaben, Ziffern, Bindestrich und Unterstrich verwenden (1 bis 64 Zeichen).",
    idTaken: "Diese ID verwendet bereits ein anderes Profil.",
    name: "Name",
    nameRequired: "Ein Name ist erforderlich.",
    group: "Gruppe",
    description: "Beschreibung",
    permissionsNote: "Hinweis zu Berechtigungen"
  },
  unchangedNote: "Modell, Berechtigungen und System-Prompt bleiben unver\xE4ndert.",
  weight: {
    title: "Kontextgewicht",
    total: "Gesamtgewicht",
    measured: "Gemessen (Plugins)",
    estimated: "Gesch\xE4tzt (MCP, etwa 3.000 je Server)",
    atLeast: "mindestens",
    measuring: (n) => `${n} ${plural(n, "Plugin wird", "Plugins werden")} gemessen`,
    failed: (n) => `${n} ${plural(n, "Messung ist", "Messungen sind")} fehlgeschlagen und nicht mitgez\xE4hlt`,
    unknown: (n) => `${n} ${plural(n, "Plugin ist", "Plugins sind")} nicht installiert und nicht mitgez\xE4hlt`,
    dirs: (n) => `${n} ${plural(n, "Plugin-Ordner l\xE4sst", "Plugin-Ordner lassen")} sich nicht messen und ${plural(n, "ist", "sind")} nicht mitgez\xE4hlt`,
    unavailableTitle: "Gewichte nicht verf\xFCgbar",
    unavailable: {
      runtime_unavailable: "Orca war nicht erreichbar, daher werden keine Gewichte angezeigt.",
      refused: "Orca hat das Lesen der Gewichte abgelehnt.",
      timeout: "Das Lesen der Gewichte hat zu lange gedauert.",
      too_large: "Die Antwort mit den Gewichten war zu gro\xDF.",
      failed: "Die Gewichte konnten nicht gelesen werden."
    },
    accountOnly: {
      ssh: "Dieser Arbeitsbereich l\xE4uft auf einem SSH-Host: Nur die Plugins deines Kontos werden gewogen.",
      runtime: "Dieser Arbeitsbereich l\xE4uft auf einem anderen Host: Nur die Plugins deines Kontos werden gewogen.",
      wsl: "Dieser Arbeitsbereich liegt in WSL: Nur die Plugins deines Kontos werden gewogen.",
      "no-workspace": "Kein Arbeitsbereich ist ge\xF6ffnet: Nur die Plugins deines Kontos werden gewogen."
    },
    mcpJsonNote: "Die .mcp.json des Arbeitsbereichs wird nicht ber\xFCcksichtigt."
  },
  plugins: {
    title: "Plugins",
    mode: { default: "Claude-Standard", custom: "Eigene Auswahl" },
    backToDefault: "Zur\xFCck zum Claude-Standard",
    firstSwitchNote: "Ein geschaltetes Plugin macht aus dem Claude-Standard eine feste Liste: Sp\xE4ter installierte Plugins bleiben f\xFCr dieses Profil aus.",
    organization: "Organisation",
    organizationOff: "Organisation \u2013 in Claudes Einstellungen aus",
    organizationRequired: "Organisation \u2013 Pflicht, l\xE4dt immer",
    notInstalled: "Nicht installiert",
    empty: "Keine Plugins installiert.",
    switchLabel: (name) => `Plugin ${name}`
  },
  delta: {
    measured: (formatted) => `+${formatted} gemessen`,
    estimated: (formatted) => `+~${formatted} MCP gesch\xE4tzt`,
    measuring: "wird gemessen\u2026",
    failed: "Messung fehlgeschlagen",
    none: "\u2013"
  },
  mcp: {
    title: "MCP-Server",
    strictLabel: "Nur Profil-Server laden",
    strictHint: "Aus: Claude l\xE4dt die Server deiner Plugins und des Arbeitsbereichs. An: nur die hier eingeschalteten Server.",
    strictSaves: (formatted) => `Spart ~${formatted} gesch\xE4tzt`,
    strictCosts: (formatted) => `Kostet ~${formatted} gesch\xE4tzt`,
    noProfileServers: "Dieses Profil hat noch keine eigenen MCP-Server. Schalte unten einen Server des Arbeitsbereichs oder eines Plugins ein oder lege einen neuen an.",
    fromPlugin: "aus einem Plugin",
    fromWorkspace: "aus dem Arbeitsbereich",
    fromAccount: "eigener Server (.claude.json), mit striktem Scope aus",
    newServer: "neu, noch nicht gespeichert",
    notLoaded: "nicht geladen",
    unapproved: "in Claude f\xFCr diesen Ordner nicht freigegeben",
    recopy: {
      stale: "Kopie veraltet",
      pending: "Wird beim Speichern neu kopiert",
      copy: "Neu kopieren",
      keep: "Alte Kopie behalten",
      commandChanged: "Befehl in der .mcp.json ge\xE4ndert (Befehl, Argumente oder URL). Neu kopiert l\xE4uft er in jedem Arbeitsbereich, in dem dieses Profil startet: vorher dort pr\xFCfen.",
      fromWorkspace: (workspace) => `Per Name verglichen mit der .mcp.json von ${workspace}; neu kopieren \xFCbernimmt diese Konfiguration`,
      fromPlugin: (plugin2) => `Per Name verglichen mit dem Plugin ${plugin2}; neu kopieren \xFCbernimmt diese Konfiguration`
    },
    readOnlyNote: "Server aus Plugins und dem Arbeitsbereich folgen den Plugin-Schaltern. Schalte \u201ENur Profil-Server laden\u201C ein, um sie einzeln zu w\xE4hlen.",
    copyNote: "Beim Speichern kopiert Orca die Konfiguration eines Arbeitsbereichs- oder Plugin-Servers ins Profil. Sp\xE4tere \xC4nderungen an der .mcp.json oder ein Plugin-Update erreichen die Kopie nicht von selbst: Ein Profil-Server, der vom gleichnamigen Server dieses Arbeitsbereichs oder eines Plugins abweicht, ist als \u201EKopie veraltet\u201C markiert, und \u201ENeu kopieren\u201C \xFCbernimmt beim Speichern dessen aktuelle Konfiguration. Ein kopierter Server aus dem Arbeitsbereich startet danach in jedem Arbeitsbereich, in dem dieses Profil startet. Darum lassen sich nur Server kopieren, die du in Claude f\xFCr diesen Ordner freigegeben hast: in Claudes R\xFCckfrage oder per enabledMcpjsonServers in deinen eigenen Einstellungen. Die .claude/settings.json des Repositorys z\xE4hlt nicht. Eine Freigabe in deinen eigenen oder verwalteten Einstellungen gilt f\xFCr jedes Repository: Kopiere nur aus einem Repository, dem du vertraust.",
    switchLabel: (name) => `MCP-Server ${name}`,
    add: {
      open: "Server hinzuf\xFCgen",
      title: "Neuer MCP-Server",
      name: "Name",
      nameHint: "Buchstaben, Ziffern, Bindestrich und Unterstrich, bis zu 64 Zeichen.",
      type: "Typ",
      types: { stdio: "Befehl (stdio)", http: "HTTP", sse: "SSE" },
      command: "Befehl",
      args: "Argumente, eines pro Zeile",
      env: "Umgebung, ein NAME=${VARIABLE} pro Zeile",
      url: "URL",
      headers: "Header, ein Name: ${VARIABLE} pro Zeile",
      secretsHint: "Kein Geheimnis geh\xF6rt hier als Text hinein: Werte f\xFCr Umgebung und Header sowie ein Token in den Argumenten (--api-key) oder der URL (?api_key=) sind ${VARIABLE}-Verweise, die Claude beim Start aus der Umgebung f\xFCllt.",
      problems: {
        nameInvalid: "Nur Buchstaben, Ziffern, Bindestrich und Unterstrich (1 bis 64 Zeichen).",
        nameTaken: "Ein Server mit diesem Namen steht schon in der Liste.",
        urlInvalid: "Gib eine http- oder https-URL ein.",
        urlCredentials: "Kein Benutzername, Passwort oder Token in der URL: Ein Token-Parameter (etwa api_key) braucht einen ${VARIABLE}-Verweis, oder leg den Token als ${VARIABLE} in einen Header.",
        args: "Ein Token nach --token, --api-key oder einer \xE4hnlichen Option muss ein ${VARIABLE}-Verweis sein, damit kein Geheimnis gespeichert wird.",
        env: "Jede Zeile NAME=${VARIABLE}. Ein ausgeschriebener Wert wird abgelehnt, damit kein Geheimnis gespeichert wird.",
        headers: "Jede Zeile Name: ${VARIABLE} oder Name: Bearer ${VARIABLE}. Ein ausgeschriebener Wert wird abgelehnt."
      },
      submit: "Hinzuf\xFCgen",
      cancel: "Abbrechen"
    }
  },
  tip: {
    badge: (runs) => `Keine Nutzung in ${runs} L\xE4ufen erkannt`,
    text: (runs) => `Kein Skill-, Agent- oder MCP-Aufruf in den letzten ${runs} L\xE4ufen erkannt`
  },
  save: {
    save: "Speichern",
    create: "Profil anlegen",
    saving: "Wird gespeichert\u2026",
    discard: "\xC4nderungen verwerfen",
    saved: "Gespeichert. Im Start-Picker ausw\xE4hlbar.",
    confirmDiscardTitle: "Ungespeicherte \xC4nderungen verwerfen?",
    confirmDiscard: "Verwerfen",
    keepEditing: "Weiter bearbeiten",
    restored: "Ungespeicherter Entwurf wiederhergestellt.",
    changedTitle: "Inzwischen ge\xE4ndert",
    changed: "Dieses Profil wurde ge\xE4ndert, nachdem du mit dem Bearbeiten begonnen hast.",
    reload: "Neu laden",
    saveAsCopy: "Als Kopie speichern",
    gone: "Das bearbeitete Profil gibt es nicht mehr. Der Entwurf wurde verworfen.",
    failureTitle: "Nicht gespeichert",
    reasons: {
      invalid_profile: "Das Profil ist ung\xFCltig. Name und ID pr\xFCfen.",
      account_profile: "Ein mit einem Claude-Konto verkn\xFCpftes Profil l\xE4sst sich hier nicht \xE4ndern. Kopiere es stattdessen.",
      default_read_only: "Ein Standardprofil l\xE4sst sich nicht \xE4ndern. Kopiere es stattdessen.",
      reserved_default_id: "Diese ID geh\xF6rt zu einem Standardprofil.",
      central_id: "Ein zentrales Profil verwendet diese ID bereits.",
      id_taken: "Diese ID verwendet bereits ein anderes Profil.",
      not_found: "Das Profil gibt es nicht mehr.",
      conflict: "Das Profil wurde ge\xE4ndert, nachdem du mit dem Bearbeiten begonnen hast.",
      unknown_mcp_server: "Ein MCP-Server lie\xDF sich dort, wo er gew\xE4hlt wurde, nicht lesen: im Profil, in der .mcp.json des Arbeitsbereichs oder im Plugin.",
      unapproved_mcp_server: "Ein MCP-Server aus dem Arbeitsbereich ist in Claude f\xFCr seinen Ordner nicht freigegeben oder dort abgelehnt. Gib ihn in Claude frei und speichere erneut.",
      invalid_mcp_server: "Ein neuer MCP-Server ist ung\xFCltig: Werte f\xFCr Umgebung und Header m\xFCssen ${VARIABLE}-Verweise sein.",
      unavailable: "Dieses Orca kann keine Profile speichern."
    },
    requestFailed: {
      runtime_unavailable: "Orca war nicht erreichbar.",
      refused: "Orca hat die Anfrage abgelehnt.",
      timeout: "Orca hat zu lange f\xFCr die Antwort gebraucht.",
      too_large: "Die Anfrage war zu gro\xDF.",
      failed: "Die Anfrage ist fehlgeschlagen."
    }
  },
  loadFailed: {
    runtime_unavailable: "Orca war nicht erreichbar. L\xE4uft die App?",
    refused: "Orca hat das Auflisten der Profile abgelehnt.",
    timeout: "Orca hat zu lange f\xFCr die Antwort gebraucht.",
    too_large: "Die Profilliste war zu gro\xDF.",
    failed: "Die Profile konnten nicht geladen werden."
  },
  loadRefused: {
    method_missing: "Dieses Orca kann keine Profile bearbeiten. Daf\xFCr ist der INNONAV-Fork von Orca n\xF6tig (die Profilmethoden kommen von ihm).",
    access_denied: "Orca hat den Zugriff des Plugins nicht angenommen. Starte Orca neu und versuche es erneut; bleibt es dabei, erreicht das Plugin wahrscheinlich eine andere Orca-Instanz."
  },
  tipsBasis: "Tipps stammen aus deinen letzten L\xE4ufen. Erkannt werden Skills, Subagenten und MCP-Aufrufe, Slash-Befehle und Hooks nicht.",
  usageUnavailable: "Nutzungstipps sind nicht verf\xFCgbar: Die Nutzungserfassung ist aus oder hat noch keine L\xE4ufe."
};

// fork-plugins/agent-profile-editor/src/messages-en.ts
var MESSAGES_EN = {
  title: "Agent profiles",
  loading: "Loading profiles\u2026",
  retry: "Try again",
  noProfiles: "No profiles yet",
  noProfilesHint: "Create one to choose what Claude loads at the start.",
  profileLabel: "Profile",
  newProfile: "New",
  copyProfile: "Copy",
  copyToEdit: "Copy to edit",
  newProfileName: "New profile",
  groups: { local: "Local", default: "Default", central: "Central" },
  badges: { local: "Local", default: "Default", central: "Central", account: "Account" },
  copyOnly: {
    central: "A central profile is shared by your team and cannot be changed here.",
    default: "A default profile stays as shipped. Copy it to change it.",
    account: "This profile is linked to a Claude account. Copying it drops the account link."
  },
  readOnlyTitle: "Read-only",
  reset: {
    outdatedTitle: "Newer template available",
    outdated: "This default profile is an older copy of its template. Reset it to get the current one.",
    editedTitle: "Changed default profile",
    edited: (backupId) => `This default profile differs from its template. A reset keeps your version as the local profile "${backupId}".`,
    button: "Reset to template",
    resetting: "Resetting\u2026",
    done: "Reset to the current template.",
    doneWithBackup: (backupId) => `Reset to the current template. Your version is kept as "${backupId}".`,
    failureTitle: "Not reset",
    reasons: {
      unknown_default: "Orca has no template for this profile.",
      shadowed_by_central: "A central profile with this ID hides the default profile.",
      unavailable: "This Orca cannot store profiles."
    }
  },
  fields: {
    id: "ID",
    idHint: "Letters, digits, dash and underscore, up to 64 characters.",
    idInvalid: "Use letters, digits, dash and underscore only (1 to 64 characters).",
    idTaken: "This ID is already used by another profile.",
    name: "Name",
    nameRequired: "A name is required.",
    group: "Group",
    description: "Description",
    permissionsNote: "Permissions note"
  },
  unchangedNote: "Model, permissions and system prompt stay unchanged.",
  weight: {
    title: "Context weight",
    total: "Total weight",
    measured: "Measured (plugins)",
    estimated: "Estimated (MCP, about 3,000 per server)",
    atLeast: "at least",
    measuring: (n) => `${n} ${plural(n, "plugin is", "plugins are")} being measured`,
    failed: (n) => `${n} ${plural(n, "measurement", "measurements")} failed and not counted`,
    unknown: (n) => `${n} ${plural(n, "plugin is", "plugins are")} not installed and not counted`,
    dirs: (n) => `${n} plugin ${plural(n, "folder", "folders")} cannot be measured and not counted`,
    unavailableTitle: "Weights unavailable",
    unavailable: {
      runtime_unavailable: "Orca could not be reached, so no weights are shown.",
      refused: "Orca refused to read the weights.",
      timeout: "Reading the weights took too long.",
      too_large: "The weights answer was too large.",
      failed: "The weights could not be read."
    },
    accountOnly: {
      ssh: "This workspace runs on an SSH host: only your account\u2019s plugins are weighed.",
      runtime: "This workspace runs on another host: only your account\u2019s plugins are weighed.",
      wsl: "This workspace is in WSL: only your account\u2019s plugins are weighed.",
      "no-workspace": "No workspace is open: only your account\u2019s plugins are weighed."
    },
    mcpJsonNote: "The workspace .mcp.json is not considered."
  },
  plugins: {
    title: "Plugins",
    mode: { default: "Claude default", custom: "Custom selection" },
    backToDefault: "Back to Claude default",
    firstSwitchNote: "Switching one plugin turns the Claude default into a fixed list: plugins you install later stay off for this profile.",
    organization: "Organization",
    organizationOff: "Organization \u2013 off in Claude\u2019s settings",
    organizationRequired: "Organization \u2013 required, always loads",
    notInstalled: "Not installed",
    empty: "No plugins are installed.",
    switchLabel: (name) => `Plugin ${name}`
  },
  delta: {
    measured: (formatted) => `+${formatted} measured`,
    estimated: (formatted) => `+~${formatted} MCP estimated`,
    measuring: "measuring\u2026",
    failed: "measurement failed",
    none: "\u2013"
  },
  mcp: {
    title: "MCP servers",
    strictLabel: "Load only profile servers",
    strictHint: "Off: Claude loads the servers of your plugins and the workspace. On: only the servers switched on here.",
    strictSaves: (formatted) => `Saves ~${formatted} estimated`,
    strictCosts: (formatted) => `Adds ~${formatted} estimated`,
    noProfileServers: "This profile has no MCP servers of its own yet. Switch on a server of the workspace or a plugin below, or add a new one.",
    fromPlugin: "from a plugin",
    fromWorkspace: "from the workspace",
    fromAccount: "your own server (.claude.json), off with a strict scope",
    newServer: "new, not saved yet",
    notLoaded: "not loaded",
    unapproved: "not approved in Claude for this folder",
    recopy: {
      stale: "Copy out of date",
      pending: "Copied again on save",
      copy: "Copy again",
      keep: "Keep old copy",
      commandChanged: "Command changed in the .mcp.json (command, arguments or URL). Copied again, it runs in every workspace this profile starts in: check it there first.",
      // Matched by name only: the source need not be where the copy came from (#120).
      fromWorkspace: (workspace) => `Compared by name with the .mcp.json of ${workspace}; copying again takes that config`,
      fromPlugin: (plugin2) => `Compared by name with plugin ${plugin2}; copying again takes that config`
    },
    readOnlyNote: "Servers of plugins and the workspace follow the plugin switches. Turn on \u201CLoad only profile servers\u201D to pick them one by one.",
    copyNote: "Saving copies the config of a workspace or plugin server into the profile. Later changes to the .mcp.json or a plugin update do not reach the copy by themselves: a profile server that differs from the server of the same name in this workspace or a plugin is marked \u201CCopy out of date\u201D, and \u201CCopy again\u201D takes that server\u2019s current config on save. A copied workspace server then starts in every workspace this profile starts in, so only servers you approved in Claude for this folder can be copied: in Claude\u2019s prompt, or in enabledMcpjsonServers of your own settings. The repository\u2019s own .claude/settings.json does not count. An approval in your own or managed settings covers every repository: copy only from a repository you trust.",
    switchLabel: (name) => `MCP server ${name}`,
    add: {
      open: "Add server",
      title: "New MCP server",
      name: "Name",
      nameHint: "Letters, digits, dash and underscore, up to 64 characters.",
      type: "Type",
      types: { stdio: "Command (stdio)", http: "HTTP", sse: "SSE" },
      command: "Command",
      args: "Arguments, one per line",
      env: "Environment, one NAME=${VARIABLE} per line",
      url: "URL",
      headers: "Headers, one Name: ${VARIABLE} per line",
      secretsHint: "No secret goes in here as text: environment and header values, and a token in the arguments (--api-key) or the URL (?api_key=), are ${VARIABLE} references that Claude fills in from the environment at the start.",
      problems: {
        nameInvalid: "Use letters, digits, dash and underscore only (1 to 64 characters).",
        nameTaken: "A server with this name is already listed.",
        urlInvalid: "Enter an http or https URL.",
        urlCredentials: "No user name, password or token in the URL: a token parameter (such as api_key) takes a ${VARIABLE} reference, or put the token in a header as ${VARIABLE}.",
        args: "A token after --token, --api-key or a similar flag must be a ${VARIABLE} reference, so no secret is stored.",
        env: "Each line NAME=${VARIABLE}. A value written out is refused, so no secret is stored.",
        headers: "Each line Name: ${VARIABLE} or Name: Bearer ${VARIABLE}. A value written out is refused."
      },
      submit: "Add",
      cancel: "Cancel"
    }
  },
  tip: {
    badge: (runs) => `No use detected in ${runs} runs`,
    text: (runs) => `No skill, agent or MCP call detected in the last ${runs} runs`
  },
  save: {
    save: "Save",
    create: "Create profile",
    saving: "Saving\u2026",
    discard: "Discard changes",
    saved: "Saved. Selectable in the start picker.",
    confirmDiscardTitle: "Discard unsaved changes?",
    confirmDiscard: "Discard",
    keepEditing: "Keep editing",
    restored: "Unsaved draft restored.",
    changedTitle: "Changed meanwhile",
    changed: "This profile was changed after you started editing.",
    reload: "Reload",
    saveAsCopy: "Save as copy",
    gone: "The profile you were editing no longer exists. The draft was discarded.",
    failureTitle: "Not saved",
    reasons: {
      invalid_profile: "The profile is not valid. Check the name and ID.",
      account_profile: "A profile linked to a Claude account cannot be changed here. Copy it instead.",
      default_read_only: "A default profile cannot be changed. Copy it instead.",
      reserved_default_id: "This ID belongs to a default profile.",
      central_id: "A central profile already uses this ID.",
      id_taken: "This ID is already used by another profile.",
      not_found: "The profile does not exist any more.",
      conflict: "The profile was changed after you started editing.",
      unknown_mcp_server: "An MCP server could not be read where it was picked: the profile, the workspace .mcp.json or the plugin.",
      unapproved_mcp_server: "A workspace MCP server is not approved in Claude for its folder, or rejected there. Approve it in Claude, then save again.",
      invalid_mcp_server: "A new MCP server is not valid: environment and header values must be ${VARIABLE} references.",
      unavailable: "This Orca cannot store profiles."
    },
    requestFailed: {
      runtime_unavailable: "Orca could not be reached.",
      refused: "Orca refused the request.",
      timeout: "Orca took too long to answer.",
      too_large: "The request was too large.",
      failed: "The request failed."
    }
  },
  loadFailed: {
    runtime_unavailable: "Orca could not be reached. Is the app running?",
    refused: "Orca refused to list the profiles.",
    timeout: "Orca took too long to answer.",
    too_large: "The profile list was too large.",
    failed: "The profiles could not be loaded."
  },
  loadRefused: {
    method_missing: "This Orca cannot edit profiles. The editor needs the INNONAV fork of Orca (the profile methods are fork code).",
    access_denied: "Orca did not accept the access of this plugin. Restart Orca, then try again; if it persists, the plugin may be reaching a different Orca instance."
  },
  tipsBasis: "Tips come from your recent runs. Skills, subagents and MCP calls are detected; slash commands and hooks are not.",
  usageUnavailable: "Usage tips are not available: usage tracking is off or has no runs yet."
};

// fork-plugins/agent-profile-editor/src/messages.ts
var formatTokens = (tokens, locale) => new Intl.NumberFormat(locale).format(Math.round(tokens));
function uiLocale() {
  try {
    return env.locale;
  } catch {
    return void 0;
  }
}
var M = localizedCatalog({ en: MESSAGES_EN, de: MESSAGES_DE }, uiLocale);

// src/shared/agent-profile/universe/profile-start-decision.ts
function decideProfileStart(args) {
  const refuse = (code) => ({ kind: "refuse", code });
  if (args.host === "none") {
    return refuse("no_workspace");
  }
  if (args.entry === null || args.currentDigest === null) {
    return refuse("unknown");
  }
  if (args.currentDigest !== args.expectedDigest) {
    return refuse("stale");
  }
  if (args.host !== "local") {
    return refuse("host_unsupported");
  }
  if (args.entry.accountLinked) {
    return refuse("account_unsupported");
  }
  return { kind: "start" };
}

// src/shared/agent-profile/universe/profile-preflight-answer.ts
function preflightVerdict(findings) {
  const errors = findings.filter((finding) => finding.severity === "error");
  const warnings = findings.filter((finding) => finding.severity !== "error");
  return { blocked: errors.length > 0, errors, warnings };
}

// src/shared/agent-profile/agent-profile-preflight-text.ts
var CODES_NAMING_A_SERVER = /* @__PURE__ */ new Set([
  "mcp_server_invalid",
  "mcp_env_unset",
  "mcp_script_missing",
  "mcp_tool_server_unknown",
  "mcp_tool_out_of_scope"
]);
function agentProfilePreflightText(finding, texts) {
  if (!Object.hasOwn(texts, finding.code)) {
    return finding.message;
  }
  const server = finding.params?.server;
  if (CODES_NAMING_A_SERVER.has(finding.code) && !server) {
    return finding.message;
  }
  const flags = finding.params?.flags;
  if (finding.code === "sideload_disabled" && !flags?.length) {
    return finding.message;
  }
  return texts[finding.code](finding.subject, server ?? "", (flags ?? []).join(", "));
}

// src/shared/agent-profile/universe/profile-start-failure-text.ts
function profileStartFailureText(answer, texts) {
  switch (answer.code) {
    case "no_workspace":
    case "unknown":
    case "stale":
    case "host_unsupported":
    case "account_unsupported":
      return texts.refused[answer.code];
    case "agent_unsupported":
      return texts.agentUnsupported;
    case "id_invalid":
      return texts.idInvalid;
    case "preflight_failed":
      return texts.preflightFailed;
    case "launch_failed":
      return answer.message ? texts.launchFailed(answer.message) : texts.runtime.failed;
    case "workspace_changed":
      return texts.workspaceChanged;
    case "start_in_progress":
      return texts.inProgress;
    case "runtime_failed":
      return texts.runtime[answer.error.kind];
    default:
      return unknownCodeText(answer, texts);
  }
}
function unknownCodeText(answer, texts) {
  const message = typeof answer === "object" && answer !== null && "message" in answer ? answer.message : void 0;
  return typeof message === "string" && message ? message : texts.runtime.failed;
}

// fork-plugins/agent-profile-editor/src/universe-messages-de.ts
var UNIVERSE_DE = {
  title: "Profil-Universum",
  loading: "Profilkarte wird geladen\u2026",
  refresh: "Aktualisieren",
  retry: "Erneut versuchen",
  methodMissing: "Dieses Orca unterst\xFCtzt die Profilkarte nicht. Daf\xFCr ist der INNONAV-Fork von Orca n\xF6tig (Start und Gewichte kommen von ihm).",
  empty: {
    title: "Noch keine Profile",
    description: "Lege im Editor ein Profil an, dann erscheint es hier."
  },
  unnamedRole: "Ohne Gruppe",
  tokens: (formatted) => `${formatted} Token`,
  atLeast: "mindestens",
  more: {
    profiles: (n) => `+${n} ${plural(n, "weiteres Profil", "weitere Profile")} in der Tabelle`,
    plugins: (n) => `+${n}`
  },
  unknownWeight: "Gewicht unbekannt",
  mapLabel: "Profilkarte: Fl\xE4che ist Kontextgewicht",
  tableLabel: "Profile",
  columns: {
    profile: "Profil",
    role: "Rolle",
    weight: "Gewicht",
    plugins: "Plugins"
  },
  legend: {
    title: "So liest du die Karte",
    area: "Fl\xE4che ist Kontextgewicht: erst Rollen, dann Profile, dann Plugins.",
    shared: { term: "Geteiltes Plugin", text: "von zwei oder mehr Profilen geladen." },
    synced: {
      term: "Synchronisiert",
      text: "von deiner Organisation; ein Profil mit Plugin-Liste l\xE4dt es nur, wenn es das Plugin nennt, ein Pflicht-Plugin immer."
    },
    mcp: { term: "MCP-Server", text: "ein Pauschalwert, keine Messung." },
    pending: "Wird gemessen: als schmale Kachel, bis die Zahl da ist."
  },
  badge: {
    shared: (count) => `geteilt \xD7${count}`,
    synced: "synchronisiert",
    mcp: "MCP gesch\xE4tzt",
    measuring: "wird gemessen",
    failed: "nicht gemessen",
    central: "Zentral",
    default: "Standard",
    local: "Lokal",
    account: "Konto"
  },
  weights: {
    workspaceMissing: "Kein Arbeitsbereich ist ge\xF6ffnet: Nur die Plugins deines Kontos werden gewogen.",
    unavailable: "Es werden keine Gewichte angezeigt, daher sind alle Fl\xE4chen gleich gro\xDF."
  },
  card: {
    back: "Zur\xFCck zur Karte",
    brings: "Plugins, die es l\xE4dt",
    noPlugins: "Es l\xE4dt keine Plugins.",
    implicitPlugins: "L\xE4dt, was in deinem Konto aktiviert ist. Den Editor \xF6ffnen, um die Liste zu sehen.",
    switchesOff: "Schaltet ab",
    nothingOff: "Nichts",
    mcpEstimated: (count, formatted) => `${count} MCP-Server, etwa ${formatted} Token (gesch\xE4tzt)`,
    weight: "Gewicht",
    measured: "Gemessen (Plugins)",
    estimated: "Gesch\xE4tzt (MCP)",
    model: "Modell",
    permissions: "Berechtigungen",
    permissionsFromOrca: "Orca-Einstellung",
    toolsAllowed: (n) => `${n} erlaubt`,
    toolsDenied: (n) => `${n} gesperrt`,
    unmeasured: (n) => `${n} ${plural(n, "Plugin ist", "Plugins sind")} nicht gemessen und nicht mitgez\xE4hlt`,
    unknown: (n) => `${n} ${plural(n, "Plugin ist", "Plugins sind")} nicht installiert und nicht mitgez\xE4hlt`,
    dirs: (n) => `${n} ${plural(n, "Plugin-Ordner l\xE4sst", "Plugin-Ordner lassen")} sich nicht messen und ${plural(n, "ist", "sind")} nicht mitgez\xE4hlt`,
    sharedWith: (n) => `auch in ${n} ${plural(n, "anderen Profil", "anderen Profilen")}`
  },
  editor: {
    open: "Im Editor \xF6ffnen",
    view: "Im Editor ansehen",
    // The panel title comes from the manifest, which has no translations: keep its English name.
    hint: "Das Panel \u201EAgent profiles\u201C in der rechten Seitenleiste \xF6ffnen, um dieses Profil zu bearbeiten."
  },
  start: {
    button: (workspace) => `In ${workspace} starten`,
    starting: "Wird gestartet\u2026",
    started: "Gestartet. Das Claude-Terminal ist im Arbeitsbereich ge\xF6ffnet.",
    failedTitle: "Nicht gestartet",
    findings: "Die Vorabpr\xFCfung hat gefunden:",
    preflightFailed: "Das Profil hat die Pr\xFCfung auf diesem Computer nicht bestanden.",
    agentUnsupported: "Profile gelten nur f\xFCr Claude.",
    idInvalid: "Die Profil-ID ist ung\xFCltig.",
    // The detail is Orca's own error text, which has no translation.
    launchFailed: (detail) => `Der Start ist fehlgeschlagen: ${detail}`,
    workspaceChanged: "Inzwischen ist ein anderer Arbeitsbereich im Fokus. Die Karte wird f\xFCr ihn neu gezeichnet; danach erneut starten.",
    inProgress: "Dieses Profil wird bereits gestartet.",
    refused: {
      no_workspace: "\xD6ffne einen Arbeitsbereich, um ein Profil darin zu starten.",
      unknown: "Das Profil gibt es nicht mehr.",
      stale: "Das Profil wurde ge\xE4ndert, seit die Karte gezeichnet wurde. Die Karte wird neu geladen.",
      host_unsupported: "Profile starten nur auf diesem Computer, nicht auf einem entfernten Host, in WSL oder im Web-Client.",
      account_unsupported: "Ein mit einem Claude-Konto verkn\xFCpftes Profil kann noch nicht starten."
    },
    runtime: {
      runtime_unavailable: "Orca war nicht erreichbar.",
      refused: "Orca hat den Start abgelehnt.",
      timeout: "Orca hat zu lange gebraucht, um das Profil zu starten.",
      too_large: "Die Antwort war zu gro\xDF.",
      failed: "Der Start ist fehlgeschlagen."
    }
  },
  preflight: {
    checking: "Das Profil wird auf diesem Computer gepr\xFCft\u2026",
    blockedTitle: "Start ist gesperrt",
    blocked: "Behebe das zuerst auf diesem Computer und pr\xFCfe dann erneut:",
    recheck: "Erneut pr\xFCfen",
    warningsTitle: "Startet mit Warnungen",
    unavailable: "Das Profil konnte nicht vorab gepr\xFCft werden. Der Start pr\xFCft es."
  },
  finding: {
    plugin_missing: (subject) => `Plugin ${subject} ist hier nicht installiert.`,
    plugin_folder_missing: (subject) => `Plugin ${subject} ist installiert, aber sein Ordner fehlt auf der Festplatte.`,
    plugin_dir_missing: (subject) => `Plugin-Ordner ${subject} existiert nicht.`,
    mcp_server_invalid: (_subject, server) => `MCP-Server ${server} hat weder einen Befehl noch eine URL.`,
    mcp_env_unset: (subject, server) => `MCP-Server ${server} liest die Variable ${subject}, die in Orcas Umgebung nicht gesetzt ist.`,
    mcp_script_missing: (subject, server) => `MCP-Server ${server} startet ${subject}, aber die Datei existiert nicht.`,
    mcp_tool_server_unknown: (subject, server) => `Tool ${subject} nennt MCP-Server ${server}, der nirgends definiert ist, wo dieser Start nachsieht.`,
    mcp_tool_out_of_scope: (subject, server) => `Tool ${subject} nennt MCP-Server ${server}, den der strikte MCP-Umfang dieses Profils nicht l\xE4dt.`,
    agent_unknown: (subject) => `--agent ${subject} nennt keinen Agenten, den dieser Start laden kann.`,
    sideload_disabled: (_subject, _server, flags) => `Die verwalteten Einstellungen deiner Organisation (disableSideloadFlags) lassen Claude ${flags} verwerfen.`
  },
  central: {
    title: "Zentraler Profilordner",
    unreadable: (path) => `Der Ordner kann nicht gelesen werden: ${path}. Seine Profile fehlen in der Karte.`,
    writable: (path) => `Andere Benutzer k\xF6nnen in ${path} schreiben und damit diese Profile \xE4ndern.`,
    invalid: (file) => `${file} ist kein g\xFCltiges Profil und wird ausgelassen.`,
    duplicate: (file, id) => `${file} wiederholt die Profil-ID "${id}" und wird ausgelassen.`
  },
  loadFailed: {
    runtime_unavailable: "Orca war nicht erreichbar. L\xE4uft die App?",
    refused: "Orca hat das Lesen der Profile abgelehnt.",
    timeout: "Orca hat zu lange f\xFCr die Antwort gebraucht.",
    too_large: "Die Profilliste war zu gro\xDF.",
    failed: "Die Profile konnten nicht geladen werden."
  }
};

// fork-plugins/agent-profile-editor/src/universe-messages-en.ts
var UNIVERSE_EN = {
  title: "Profile universe",
  loading: "Loading the profile map\u2026",
  refresh: "Refresh",
  retry: "Try again",
  methodMissing: "This Orca has no profile map support. It needs the INNONAV fork of Orca (the start and the weights come from it).",
  empty: {
    title: "No profiles yet",
    description: "Create a profile in the editor, then it shows up here."
  },
  unnamedRole: "No group",
  tokens: (formatted) => `${formatted} tokens`,
  atLeast: "at least",
  more: {
    profiles: (n) => `+${n} more ${plural(n, "profile", "profiles")} in the table`,
    plugins: (n) => `+${n}`
  },
  unknownWeight: "weight unknown",
  mapLabel: "Profile map: area is context weight",
  tableLabel: "Profiles",
  columns: {
    profile: "Profile",
    role: "Role",
    weight: "Weight",
    plugins: "Plugins"
  },
  legend: {
    title: "How to read the map",
    area: "Area is context weight: roles, then profiles, then plugins.",
    shared: { term: "Shared plugin", text: "loaded by two or more profiles." },
    synced: {
      term: "Synced",
      text: "from your organization; a profile with a plugin list loads it only when it names it, a required one always."
    },
    mcp: { term: "MCP servers", text: "a flat estimate, not a measurement." },
    pending: "Measuring: shown as a thin tile until the number arrives."
  },
  badge: {
    shared: (count) => `shared \xD7${count}`,
    synced: "synced",
    mcp: "MCP estimated",
    measuring: "measuring",
    failed: "not measured",
    central: "Central",
    default: "Default",
    local: "Local",
    account: "Account"
  },
  weights: {
    workspaceMissing: "No workspace is open: only your account\u2019s plugins are weighed.",
    unavailable: "No weights are shown, so all areas are equal."
  },
  card: {
    back: "Back to the map",
    brings: "Plugins it loads",
    noPlugins: "No plugins load.",
    implicitPlugins: "Loads whatever your account has enabled. Open the editor to see the list.",
    switchesOff: "Switches off",
    nothingOff: "Nothing",
    mcpEstimated: (count, formatted) => `${count} MCP ${plural(count, "server", "servers")}, about ${formatted} tokens (estimated)`,
    weight: "Weight",
    measured: "Measured (plugins)",
    estimated: "Estimated (MCP)",
    model: "Model",
    permissions: "Permissions",
    permissionsFromOrca: "Orca\u2019s setting",
    toolsAllowed: (n) => `${n} allowed`,
    toolsDenied: (n) => `${n} denied`,
    unmeasured: (n) => `${n} ${plural(n, "plugin is", "plugins are")} not measured and not counted`,
    unknown: (n) => `${n} ${plural(n, "plugin is", "plugins are")} not installed and not counted`,
    dirs: (n) => `${n} plugin ${plural(n, "folder", "folders")} cannot be measured and not counted`,
    sharedWith: (n) => `also in ${n} other ${plural(n, "profile", "profiles")}`
  },
  editor: {
    open: "Open in editor",
    view: "View in editor",
    hint: "Open the Agent profiles panel in the right sidebar to edit this profile."
  },
  start: {
    button: (workspace) => `Start in ${workspace}`,
    starting: "Starting\u2026",
    started: "Started. The Claude terminal opened in the workspace.",
    failedTitle: "Not started",
    findings: "Preflight found:",
    preflightFailed: "The profile failed its check on this computer.",
    // Why a start did not happen, by code (profile-start-failure-text.ts); main's English stays in its logs.
    agentUnsupported: "Profiles only apply to Claude.",
    idInvalid: "The profile id is invalid.",
    launchFailed: (detail) => `The start failed: ${detail}`,
    workspaceChanged: "Another workspace is focused now. The map is redrawn for it; start again.",
    inProgress: "This profile is already starting.",
    refused: {
      no_workspace: "Open a workspace to start a profile in it.",
      unknown: "The profile no longer exists.",
      stale: "The profile changed since the map was drawn. The map is refreshed.",
      host_unsupported: "Profiles only start on this computer, not on a remote host, WSL or the web client.",
      account_unsupported: "A profile linked to a Claude account cannot start yet."
    },
    runtime: {
      runtime_unavailable: "Orca could not be reached.",
      refused: "Orca refused the start.",
      timeout: "Orca took too long to start the profile.",
      too_large: "The answer was too large.",
      failed: "The start failed."
    }
  },
  preflight: {
    checking: "Checking the profile on this computer\u2026",
    blockedTitle: "Start is blocked",
    blocked: "Fix these on this computer first, then check again:",
    recheck: "Check again",
    warningsTitle: "Starts with warnings",
    unavailable: "The profile could not be checked in advance. The start checks it."
  },
  // One wording per preflight finding code (agent-profile-preflight-text.ts); names and paths only.
  finding: {
    plugin_missing: (subject) => `Plugin ${subject} is not installed here.`,
    plugin_folder_missing: (subject) => `Plugin ${subject} is installed, but its folder is gone from disk.`,
    plugin_dir_missing: (subject) => `Plugin folder ${subject} does not exist.`,
    mcp_server_invalid: (_subject, server) => `MCP server ${server} has neither a command nor a url.`,
    mcp_env_unset: (subject, server) => `MCP server ${server} reads ${subject}, which is not set in Orca's environment.`,
    mcp_script_missing: (subject, server) => `MCP server ${server} starts ${subject}, which does not exist.`,
    mcp_tool_server_unknown: (subject, server) => `Tool ${subject} names MCP server ${server}, which is not defined anywhere this start can see.`,
    mcp_tool_out_of_scope: (subject, server) => `Tool ${subject} names MCP server ${server}, which this profile's strict MCP scope does not load.`,
    agent_unknown: (subject) => `--agent ${subject} names no agent this start can load.`,
    sideload_disabled: (_subject, _server, flags) => `Your organization's managed settings (disableSideloadFlags) make Claude discard ${flags}.`
  },
  central: {
    title: "Central profile folder",
    unreadable: (path) => `The folder cannot be read: ${path}. Its profiles are missing from the map.`,
    writable: (path) => `Other users can write to ${path}, so they could change these profiles.`,
    invalid: (file) => `${file} is not a valid profile and is left out.`,
    duplicate: (file, id) => `${file} repeats the profile id "${id}" and is left out.`
  },
  loadFailed: {
    runtime_unavailable: "Orca could not be reached. Is the app running?",
    refused: "Orca refused to read the profiles.",
    timeout: "Orca took too long to answer.",
    too_large: "The profile list was too large.",
    failed: "The profiles could not be loaded."
  }
};

// fork-plugins/agent-profile-editor/src/universe-messages.ts
var U = localizedCatalog({ en: UNIVERSE_EN, de: UNIVERSE_DE }, uiLocale);
function centralWarningText(warning) {
  switch (warning.code) {
    case "central_folder_unreadable":
      return U.central.unreadable(warning.path);
    case "central_folder_writable_by_others":
      return U.central.writable(warning.path);
    case "central_profile_invalid":
      return U.central.invalid(warning.file);
    case "central_profile_duplicate_id":
      return U.central.duplicate(warning.file, warning.id);
  }
}
function findingText(finding) {
  return agentProfilePreflightText(finding, U.finding);
}
function startFailureText(answer) {
  return profileStartFailureText(answer, U.start);
}

// src/shared/agent-profile/editor/editor-failure.ts
function failureFromPanelRequestError(error) {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
  switch (code) {
    case "timeout":
      return { kind: "timeout" };
    case "too_large":
      return { kind: "too_large" };
    case "capability_denied":
    case "consent_required":
    case "not_permitted":
      return { kind: "refused", detail: code };
    case "unavailable":
      return { kind: "failed", detail: "The plugin worker did not start." };
    default:
      return { kind: "failed" };
  }
}

// src/shared/agent-profile/editor/latest-gate.ts
function createLatestGate() {
  let latest = 0;
  let settled = true;
  return {
    begin() {
      latest += 1;
      settled = false;
      const number = latest;
      const ticket = (() => number === latest);
      ticket.settle = () => {
        if (number === latest) {
          settled = true;
        }
      };
      return ticket;
    },
    busy: () => !settled
  };
}

// src/shared/agent-profile/universe/start-guard.ts
function createStartGuard() {
  let epoch = 0;
  let runningEpoch = null;
  return {
    begin() {
      if (runningEpoch === epoch) {
        return null;
      }
      const mine = epoch;
      runningEpoch = mine;
      return {
        isCurrent: () => mine === epoch,
        finish() {
          if (runningEpoch === mine) {
            runningEpoch = null;
          }
        }
      };
    },
    reset() {
      epoch += 1;
    }
  };
}

// fork-plugins/agent-profile-editor/src/universe-state.ts
var universeLoad = atom("universe.load", { status: "loading" });
var selectedProfileId = atom("universe.selected", null);
var universeStart = atom("universe.start", { status: "idle" });
var universePreflight = atom("universe.preflight", { status: "idle" });
var editorHint = atom(
  "universe.editorHint",
  null
);

// fork-plugins/agent-profile-editor/src/universe-actions.ts
var readGate = createLatestGate();
var preflightGate = createLatestGate();
var startGuard = createStartGuard();
var READ_TIMEOUT_MS = 45e3;
var START_TIMEOUT_MS = 12e4;
var PREFLIGHT_TIMEOUT_MS = 45e3;
async function refreshUniverse() {
  const isLatest = readGate.begin();
  let answer;
  try {
    answer = await plugin.request("universe.read", {}, { timeoutMs: READ_TIMEOUT_MS });
  } catch (error) {
    answer = { ok: false, error: failureFromPanelRequestError(error) };
  }
  if (!isLatest()) {
    return;
  }
  isLatest.settle();
  if (answer.ok) {
    set(universeLoad, { status: "ready", view: answer.view });
    const selected = read(selectedProfileId);
    const stillThere = answer.view.universe.roles.some(
      (role) => role.profiles.some((profile) => profile.id === selected)
    );
    if (selected !== null && !stillThere) {
      set(selectedProfileId, null);
    }
  } else if (read(universeLoad).status !== "ready") {
    set(universeLoad, { status: "failed", error: answer.error });
  }
}
function refreshUniverseUnlessBusy() {
  if (!readGate.busy()) {
    void refreshUniverse();
  }
}
async function checkPreflight(profileId) {
  const state = read(universeLoad);
  const fingerprint = state.status === "ready" ? state.view.workspace.fingerprint : null;
  if (fingerprint === null) {
    set(universePreflight, { status: "idle" });
    return;
  }
  const isLatest = preflightGate.begin();
  set(universePreflight, { status: "checking", profileId });
  let answer;
  try {
    answer = await plugin.request(
      "universe.preflight",
      { profileId, fingerprint },
      { timeoutMs: PREFLIGHT_TIMEOUT_MS }
    );
  } catch (error) {
    answer = { status: "unavailable", error: failureFromPanelRequestError(error) };
  }
  if (!isLatest()) {
    return;
  }
  isLatest.settle();
  if (read(selectedProfileId) === profileId) {
    set(universePreflight, { status: "done", profileId, answer });
  }
}
function selectProfile(profileId) {
  set(selectedProfileId, profileId);
  set(editorHint, null);
  if (read(universeStart).status !== "starting") {
    set(universeStart, { status: "idle" });
  }
  if (profileId === null) {
    preflightGate.begin();
    set(universePreflight, { status: "idle" });
  } else {
    void checkPreflight(profileId);
  }
}
function resetForWorkspaceChange() {
  startGuard.reset();
  selectProfile(null);
  set(universeStart, { status: "idle" });
  set(universeLoad, { status: "loading" });
}
async function startProfile(profileId) {
  const state = read(universeLoad);
  if (state.status !== "ready" || read(universeStart).status === "starting") {
    return;
  }
  const { view } = state;
  const profile = view.universe.roles.flatMap((role) => role.profiles).find((candidate) => candidate.id === profileId);
  if (!profile || view.workspace.fingerprint === null) {
    return;
  }
  const ticket = startGuard.begin();
  if (!ticket) {
    return;
  }
  set(universeStart, { status: "starting", profileId });
  let answer;
  try {
    answer = await plugin.request(
      "universe.start",
      {
        profileId,
        expectedDigest: profile.digest,
        fingerprint: view.workspace.fingerprint
      },
      { timeoutMs: START_TIMEOUT_MS }
    );
  } catch (error) {
    ticket.finish();
    if (!ticket.isCurrent()) {
      return;
    }
    set(universeStart, {
      status: "failed",
      profileId,
      answer: {
        ok: false,
        code: "runtime_failed",
        message: "",
        error: failureFromPanelRequestError(error)
      }
    });
    return;
  }
  ticket.finish();
  if (!ticket.isCurrent()) {
    return;
  }
  if (answer.ok) {
    set(universeStart, { status: "started", profileId });
    return;
  }
  set(universeStart, { status: "failed", profileId, answer });
  if (answer.code === "preflight_failed" && read(selectedProfileId) === profileId) {
    void checkPreflight(profileId);
  }
  if (["stale", "unknown", "workspace_changed", "no_workspace"].includes(answer.code)) {
    void refreshUniverse();
  }
}
async function openInEditor(profileId) {
  try {
    const answer = await plugin.request("universe.openEditor", { profileId }, { timeoutMs: 2e4 });
    set(editorHint, { profileId, opened: answer.opened });
  } catch {
    set(editorHint, { profileId, opened: false });
  }
}

// fork-plugins/agent-profile-editor/src/jsx-runtime.ts
import { Fragment, jsx, jsxs } from "orca/jsx-runtime";

// fork-plugins/agent-profile-editor/src/panel-weight.tsx
function WeightLine(props) {
  const weight = props.strong ? "semibold" : "regular";
  return /* @__PURE__ */ jsxs(Box, { direction: "row", justify: "between", align: "start", gap: "sm", children: [
    /* @__PURE__ */ jsx(Box, { grow: true, shrink: true, children: /* @__PURE__ */ jsx(Text, { weight, muted: !props.strong, children: props.label }) }),
    /* @__PURE__ */ jsx(Box, { shrink: false, children: /* @__PURE__ */ jsx(Text, { weight, children: props.value }) })
  ] });
}

// fork-plugins/agent-profile-editor/src/universe-card.tsx
function PluginLine(props) {
  const { plugin: plugin2 } = props;
  const tokens = plugin2.tokens === null ? plugin2.state === "pending" ? "\u2026" : plugin2.state === "unknown" ? "" : "?" : formatTokens(plugin2.tokens, props.locale);
  return /* @__PURE__ */ jsxs(Row, { justify: "between", align: "center", gap: "sm", children: [
    /* @__PURE__ */ jsx(Text, { size: "sm", truncate: true, children: plugin2.name }),
    /* @__PURE__ */ jsxs(Row, { gap: "xs", align: "center", children: [
      plugin2.synced ? /* @__PURE__ */ jsx(Badge, { tone: "neutral", children: U.badge.synced }) : null,
      plugin2.shared ? /* @__PURE__ */ jsx(Badge, { tone: "accent", children: U.badge.shared(plugin2.sharedCount) }) : null,
      plugin2.state === "pending" ? /* @__PURE__ */ jsx(Badge, { tone: "neutral", children: U.badge.measuring }) : null,
      plugin2.state === "failed" || plugin2.state === "unmeasurable" ? /* @__PURE__ */ jsx(Badge, { tone: "warning", children: U.badge.failed }) : null,
      /* @__PURE__ */ jsx(Text, { size: "sm", muted: true, children: tokens })
    ] })
  ] });
}
function FindingLines(props) {
  return /* @__PURE__ */ jsx(Stack, { gap: "xs", children: props.findings.map((finding) => /* @__PURE__ */ jsx(Text, { size: "xs", children: findingText(finding) }, `${finding.code}:${finding.subject}`)) });
}
function PreflightNote(props) {
  const { preflight } = props;
  if (preflight.status === "idle" || preflight.profileId !== props.profileId) {
    return null;
  }
  if (preflight.status === "checking") {
    return /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.preflight.checking });
  }
  const { answer } = preflight;
  if (answer.status === "unavailable") {
    return /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.preflight.unavailable });
  }
  if (answer.status !== "checked") {
    return null;
  }
  const verdict = preflightVerdict(answer.findings);
  return /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
    verdict.blocked ? /* @__PURE__ */ jsx(Callout, { tone: "danger", title: U.preflight.blockedTitle, children: /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
      /* @__PURE__ */ jsx(Text, { size: "sm", children: U.preflight.blocked }),
      /* @__PURE__ */ jsx(FindingLines, { findings: verdict.errors })
    ] }) }) : null,
    verdict.warnings.length > 0 ? /* @__PURE__ */ jsx(Callout, { tone: "warning", title: U.preflight.warningsTitle, children: /* @__PURE__ */ jsx(FindingLines, { findings: verdict.warnings }) }) : null,
    verdict.blocked ? /* @__PURE__ */ jsx(
      Button,
      {
        variant: "outline",
        size: "sm",
        icon: "refresh",
        onPress: () => void checkPreflight(props.profileId),
        children: U.preflight.recheck
      }
    ) : null
  ] });
}
function preflightClosesStart(preflight, profileId) {
  if (preflight.status === "idle" || preflight.profileId !== profileId) {
    return false;
  }
  if (preflight.status === "checking") {
    return true;
  }
  return preflight.answer.status === "checked" && preflightVerdict(preflight.answer.findings).blocked;
}
function CentralWarnings(props) {
  if (props.warnings.length === 0) {
    return null;
  }
  return /* @__PURE__ */ jsx(Callout, { tone: "warning", title: U.central.title, children: /* @__PURE__ */ jsx(Stack, { gap: "xs", children: props.warnings.map((warning, index) => /* @__PURE__ */ jsx(Text, { size: "xs", children: centralWarningText(warning) }, `${warning.code}:${index}`)) }) });
}
function StartResult(props) {
  const { start } = props;
  if (start.status === "started" && start.profileId === props.profileId) {
    return /* @__PURE__ */ jsx(Callout, { tone: "success", children: U.start.started });
  }
  if (start.status !== "failed" || start.profileId !== props.profileId) {
    return null;
  }
  const { answer } = start;
  const text = startFailureText(answer);
  const findings = "findings" in answer ? answer.findings ?? [] : [];
  return /* @__PURE__ */ jsx(Callout, { tone: "danger", title: U.start.failedTitle, children: /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
    /* @__PURE__ */ jsx(Text, { size: "sm", children: text }),
    findings.length > 0 ? /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
      /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.start.findings }),
      /* @__PURE__ */ jsx(FindingLines, { findings })
    ] }) : null
  ] }) });
}
function originBadge(profile) {
  const label = profile.accountLinked ? U.badge.account : U.badge[profile.origin];
  return /* @__PURE__ */ jsx(Badge, { tone: "neutral", children: label });
}
function UniverseCard(props) {
  const { view, profile, locale } = props;
  const start = read(universeStart);
  const preflight = read(universePreflight);
  const hint = read(editorHint);
  const decision = decideProfileStart({
    entry: { accountLinked: profile.accountLinked },
    expectedDigest: profile.digest,
    currentDigest: profile.digest,
    host: view.workspace.host
  });
  const starting = start.status === "starting" && start.profileId === profile.id;
  const prefix = profile.lowerBound ? `${U.atLeast} ` : "";
  const sharedElsewhere = (plugin2) => plugin2.shared && plugin2.sharedCount > 1;
  return /* @__PURE__ */ jsxs(Stack, { gap: "md", children: [
    /* @__PURE__ */ jsx(Button, { variant: "ghost", size: "sm", icon: "collapse", onPress: () => selectProfile(null), children: U.card.back }),
    /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
      /* @__PURE__ */ jsxs(Row, { justify: "between", align: "center", gap: "sm", children: [
        /* @__PURE__ */ jsx(Heading, { level: 2, children: profile.name }),
        originBadge(profile)
      ] }),
      profile.description ? /* @__PURE__ */ jsx(Text, { size: "sm", children: profile.description }) : null,
      profile.permissionsNote ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: profile.permissionsNote }) : null
    ] }),
    /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
      /* @__PURE__ */ jsx(
        Button,
        {
          disabled: decision.kind === "refuse" || start.status === "starting" || preflightClosesStart(preflight, profile.id),
          onPress: () => void startProfile(profile.id),
          children: starting ? U.start.starting : U.start.button(view.workspace.label ?? "\u2026")
        }
      ),
      decision.kind === "refuse" ? /* @__PURE__ */ jsx(Text, { size: "xs", tone: "warning", children: U.start.refused[decision.code] }) : /* @__PURE__ */ jsx(PreflightNote, { preflight, profileId: profile.id }),
      /* @__PURE__ */ jsx(StartResult, { start, profileId: profile.id }),
      /* @__PURE__ */ jsx(
        Button,
        {
          variant: "outline",
          size: "sm",
          icon: "edit",
          onPress: () => void openInEditor(profile.id),
          children: profile.editable ? U.editor.open : U.editor.view
        }
      ),
      hint?.profileId === profile.id && !hint.opened ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.editor.hint }) : null
    ] }),
    profile.origin === "central" ? /* @__PURE__ */ jsx(CentralWarnings, { warnings: view.warnings }) : null,
    /* @__PURE__ */ jsx(Separator, {}),
    profile.tokens === null ? /* @__PURE__ */ jsx(WeightLine, { label: U.card.weight, value: U.unknownWeight }) : /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
      /* @__PURE__ */ jsx(
        WeightLine,
        {
          label: U.card.weight,
          value: `${prefix}${formatTokens(profile.tokens.total, locale)}`,
          strong: true
        }
      ),
      /* @__PURE__ */ jsx(
        WeightLine,
        {
          label: U.card.measured,
          value: `${prefix}${formatTokens(profile.tokens.measured, locale)}`
        }
      ),
      /* @__PURE__ */ jsx(
        WeightLine,
        {
          label: U.card.estimated,
          value: formatTokens(profile.tokens.estimated, locale)
        }
      )
    ] }),
    /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
      /* @__PURE__ */ jsx(Heading, { level: 3, children: U.card.brings }),
      profile.implicitPlugins && profile.plugins.length === 0 ? /* @__PURE__ */ jsx(Text, { size: "sm", muted: true, children: U.card.implicitPlugins }) : profile.plugins.length === 0 ? /* @__PURE__ */ jsx(Text, { size: "sm", muted: true, children: U.card.noPlugins }) : profile.plugins.map((plugin2) => /* @__PURE__ */ jsxs(Stack, { gap: "none", children: [
        /* @__PURE__ */ jsx(PluginLine, { plugin: plugin2, locale }),
        sharedElsewhere(plugin2) ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.card.sharedWith(plugin2.sharedCount - 1) }) : null
      ] }, plugin2.id)),
      profile.mcp && profile.mcp.count > 0 ? /* @__PURE__ */ jsx(Text, { size: "sm", tone: "warning", children: U.card.mcpEstimated(profile.mcp.count, formatTokens(profile.mcp.tokens, locale)) }) : null
    ] }),
    profile.switchesOff !== null ? /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
      /* @__PURE__ */ jsx(Heading, { level: 3, children: U.card.switchesOff }),
      /* @__PURE__ */ jsx(Text, { size: "sm", muted: profile.switchesOff.length === 0, children: profile.switchesOff.length === 0 ? U.card.nothingOff : profile.switchesOff.join(", ") })
    ] }) : null,
    /* @__PURE__ */ jsx(
      KeyValue,
      {
        items: [
          ...profile.model ? [{ label: U.card.model, value: profile.model }] : [],
          {
            label: U.card.permissions,
            value: [
              // Without a mode the start takes Orca's own permission, not Claude's `default` (#146).
              profile.permissionMode ?? U.card.permissionsFromOrca,
              ...profile.allowedTools > 0 ? [U.card.toolsAllowed(profile.allowedTools)] : [],
              ...profile.disallowedTools > 0 ? [U.card.toolsDenied(profile.disallowedTools)] : []
            ].join(" \xB7 ")
          }
        ]
      }
    ),
    profile.unmeasured > 0 ? /* @__PURE__ */ jsx(Text, { size: "xs", tone: "warning", children: U.card.unmeasured(profile.unmeasured) }) : null,
    profile.unknownPlugins.length > 0 ? /* @__PURE__ */ jsx(Text, { size: "xs", tone: "warning", children: U.card.unknown(profile.unknownPlugins.length) }) : null,
    profile.unmeasuredPluginDirs > 0 ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.card.dirs(profile.unmeasuredPluginDirs) }) : null
  ] });
}

// fork-plugins/agent-profile-editor/src/universe-map.tsx
var pct = (value) => `${value}%`;
function tileLook(tile, locale) {
  if (tile.kind === "more") {
    return { background: "none", border: true, text: U.more.plugins(tile.count) };
  }
  if (tile.kind === "mcp") {
    return {
      background: "warning",
      border: "warning",
      text: `${U.badge.mcp} ${formatTokens(tile.tokens, locale)}`
    };
  }
  const { plugin: plugin2 } = tile;
  const tokens = plugin2.tokens === null ? "" : ` ${formatTokens(plugin2.tokens, locale)}`;
  if (plugin2.state === "pending") {
    return { background: "muted", border: true, text: `${plugin2.name} \u2026` };
  }
  if (plugin2.state === "failed" || plugin2.state === "unmeasurable") {
    return { background: "none", border: "warning", text: `${plugin2.name} ?` };
  }
  if (plugin2.synced) {
    return {
      background: "muted",
      border: "neutral",
      text: `${plugin2.name}${tokens} ${U.badge.synced}`
    };
  }
  if (plugin2.shared) {
    return {
      background: "accent",
      border: "accent",
      text: `${plugin2.name}${tokens} ${U.badge.shared(plugin2.sharedCount)}`
    };
  }
  return { background: "card", border: true, text: `${plugin2.name}${tokens}` };
}
function shortText(tile, look) {
  if (tile.kind === "plugin" && tile.plugin.shared && !tile.plugin.synced) {
    return `\xD7${tile.plugin.sharedCount}`;
  }
  return look.text.split(" ")[0];
}
function PluginTile(props) {
  const { tile } = props;
  const look = tileLook(tile, props.locale);
  return /* @__PURE__ */ jsx(
    Box,
    {
      height: pct(tile.heightPct),
      minHeight: 0,
      background: look.background,
      border: look.border,
      radius: "sm",
      paddingX: "xs",
      align: "center",
      direction: "row",
      justify: "start",
      children: tile.label === "none" ? null : /* @__PURE__ */ jsx(Text, { size: "xs", truncate: true, children: tile.label === "full" ? look.text : shortText(tile, look) })
    }
  );
}
function ProfileTile(props) {
  const { tile, profile } = props;
  const tokens = profile?.tokens;
  const subtitle = tokens === null || tokens === void 0 ? "" : `${profile?.lowerBound ? `${U.atLeast} ` : ""}${formatTokens(tokens.total, props.locale)}`;
  return /* @__PURE__ */ jsxs(
    Box,
    {
      width: pct(tile.widthPct),
      direction: "column",
      minHeight: 0,
      border: true,
      radius: "md",
      background: "card",
      children: [
        /* @__PURE__ */ jsx(List, { label: tile.name, children: /* @__PURE__ */ jsx(
          ListItem,
          {
            title: tile.name,
            ...subtitle && tile.label === "full" ? { description: subtitle } : {},
            onPress: () => selectProfile(tile.profileId)
          }
        ) }),
        tile.tiles.length > 0 ? /* @__PURE__ */ jsx(Box, { direction: "column", grow: true, minHeight: 0, gap: "none", padding: "xs", children: tile.tiles.map((plugin2, index) => /* @__PURE__ */ jsx(PluginTile, { tile: plugin2, locale: props.locale }, `${tile.profileId}:${index}`)) }) : null
      ]
    }
  );
}
function UniverseMap(props) {
  const { layout, universe, locale } = props;
  const profiles = new Map(
    universe.roles.flatMap((role) => role.profiles).map((profile) => [profile.id, profile])
  );
  return /* @__PURE__ */ jsx(Box, { direction: "column", height: layout.heightPx, gap: "xs", children: layout.roles.map((role) => /* @__PURE__ */ jsxs(
    Box,
    {
      height: pct(role.heightPct),
      minHeight: 0,
      direction: "column",
      border: true,
      radius: "md",
      background: "muted",
      padding: "xs",
      children: [
        /* @__PURE__ */ jsxs(Row, { justify: "between", gap: "xs", children: [
          /* @__PURE__ */ jsx(Text, { size: "xs", weight: "semibold", truncate: true, children: role.label ?? U.unnamedRole }),
          role.hiddenProfiles > 0 ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, truncate: true, children: U.more.profiles(role.hiddenProfiles) }) : null
        ] }),
        /* @__PURE__ */ jsx(Box, { direction: "column", grow: true, minHeight: 0, gap: "xs", children: role.rows.map((row, index) => /* @__PURE__ */ jsx(
          Box,
          {
            direction: "row",
            align: "stretch",
            height: pct(row.heightPct),
            minHeight: 0,
            gap: "xs",
            children: row.profiles.map((tile) => /* @__PURE__ */ jsx(
              ProfileTile,
              {
                tile,
                profile: profiles.get(tile.profileId),
                locale
              },
              tile.profileId
            ))
          },
          `${role.key}:${index}`
        )) })
      ]
    },
    role.key || "none"
  )) });
}
function UniverseLegend() {
  return /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
    /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.legend.area }),
    [
      ["accent", U.legend.shared],
      ["neutral", U.legend.synced],
      ["warning", U.legend.mcp]
    ].map(([tone, entry]) => /* @__PURE__ */ jsxs(Text, { size: "xs", muted: true, children: [
      /* @__PURE__ */ jsx(Badge, { tone, children: entry.term }),
      " ",
      entry.text
    ] }, tone)),
    /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: U.legend.pending })
  ] });
}
function UniverseTable(props) {
  const rows = props.universe.roles.flatMap(
    (role) => role.profiles.map((profile) => ({
      key: profile.id,
      cells: {
        profile: profile.name,
        role: role.label ?? U.unnamedRole,
        weight: profile.tokens === null ? U.unknownWeight : `${profile.lowerBound ? `${U.atLeast} ` : ""}${formatTokens(profile.tokens.total, props.locale)}`,
        plugins: profile.implicitPlugins && profile.tokens === null ? "\u2013" : profile.plugins.length
      }
    }))
  );
  return /* @__PURE__ */ jsx(
    Table,
    {
      label: U.tableLabel,
      columns: [
        { key: "profile", label: U.columns.profile, minWidth: "md" },
        { key: "role", label: U.columns.role, hideBelow: "sm" },
        { key: "weight", label: U.columns.weight, align: "end" },
        { key: "plugins", label: U.columns.plugins, align: "end", hideBelow: "md" }
      ],
      rows,
      selectionMode: "single",
      onSelectionChange: ({ keys }) => {
        if (keys[0] !== void 0) {
          selectProfile(keys[0]);
        }
      },
      onRowAction: ({ key }) => selectProfile(key)
    }
  );
}

// fork-plugins/agent-profile-editor/src/universe-panel.tsx
var POLL_MS = 3e3;
function setup(ctx) {
  void refreshUniverse();
  const timer = setInterval(() => {
    const state = read(universeLoad);
    if (state.status === "ready" && state.view.universe.polling && read(ctx.visible)) {
      refreshUniverseUnlessBusy();
    }
  }, POLL_MS);
  let seen;
  ctx.subscriptions.push(
    { dispose: () => clearInterval(timer) },
    on("workspace.changed", ({ context }) => {
      const workspace = context ? `${context.workspaceId ?? ""}|${context.branch}|${context.displayName}` : "";
      const moved = seen !== void 0 && seen !== workspace;
      seen = workspace;
      if (moved) {
        resetForWorkspaceChange();
        void refreshUniverse();
      }
    })
  );
}
function WeightsBanner(props) {
  const { weights } = props.view;
  if (weights.status === "workspace") {
    return null;
  }
  if (weights.status === "account-only") {
    return /* @__PURE__ */ jsxs(Callout, { tone: "neutral", children: [
      M.weight.accountOnly[weights.reason],
      " ",
      M.weight.mcpJsonNote
    ] });
  }
  return /* @__PURE__ */ jsxs(Callout, { tone: "warning", title: M.weight.unavailableTitle, children: [
    M.weight.unavailable[weights.error.kind],
    " ",
    U.weights.unavailable
  ] });
}
function Toolbar() {
  return /* @__PURE__ */ jsxs(Row, { justify: "between", align: "center", children: [
    /* @__PURE__ */ jsx(Text, { weight: "semibold", children: U.title }),
    /* @__PURE__ */ jsx(Button, { variant: "ghost", size: "sm", icon: "refresh", onPress: () => void refreshUniverse(), children: U.refresh })
  ] });
}
function Universe(props) {
  const { view } = props;
  const locale = env.locale;
  const selected = read(selectedProfileId);
  const profile = view.universe.roles.flatMap((role) => role.profiles).find((candidate) => candidate.id === selected);
  if (profile) {
    return /* @__PURE__ */ jsx(UniverseCard, { view, profile, locale });
  }
  if (view.universe.roles.length === 0) {
    return /* @__PURE__ */ jsxs(Stack, { gap: "md", children: [
      /* @__PURE__ */ jsx(CentralWarnings, { warnings: view.warnings }),
      /* @__PURE__ */ jsx(EmptyState, { title: U.empty.title, description: U.empty.description, icon: "layers" })
    ] });
  }
  return /* @__PURE__ */ jsxs(Stack, { gap: "md", children: [
    /* @__PURE__ */ jsx(Toolbar, {}),
    /* @__PURE__ */ jsx(CentralWarnings, { warnings: view.warnings }),
    /* @__PURE__ */ jsx(WeightsBanner, { view }),
    /* @__PURE__ */ jsx(
      UniverseMap,
      {
        layout: layoutUniverse(view.universe),
        universe: view.universe,
        locale
      }
    ),
    /* @__PURE__ */ jsx(UniverseLegend, {}),
    /* @__PURE__ */ jsx(Separator, {}),
    /* @__PURE__ */ jsx(UniverseTable, { universe: view.universe, locale })
  ] });
}
function methodMissing(state) {
  return state.error.kind === "refused" && state.error.detail === "method_not_found";
}
function Panel() {
  const state = read(universeLoad);
  if (state.status === "loading") {
    return /* @__PURE__ */ jsx(Spinner, { label: U.loading });
  }
  if (state.status === "failed") {
    return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
      /* @__PURE__ */ jsx(Callout, { tone: "danger", title: U.title, children: methodMissing(state) ? U.methodMissing : U.loadFailed[state.error.kind] }),
      /* @__PURE__ */ jsx(Button, { variant: "outline", onPress: () => void refreshUniverse(), children: U.retry })
    ] });
  }
  return /* @__PURE__ */ jsx(Universe, { view: state.view });
}
export {
  Panel as default,
  setup
};
