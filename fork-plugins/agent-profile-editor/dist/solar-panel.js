// Built from src/solar-panel.ts by build.mjs. Do not edit.

// fork-plugins/agent-profile-editor/src/solar-dom.ts
var SVG_NS = "http://www.w3.org/2000/svg";
var ROLE_COLOURS = 5;
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    node.setAttribute(name, value);
  }
  for (const child of children) {
    if (child !== null && child !== void 0 && child !== false) {
      node.append(child);
    }
  }
  return node;
}
function svg(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) {
    node.setAttribute(name, String(value));
  }
  return node;
}
function button(label, onClick, className = "", disabled = false) {
  const node = el("button", { type: "button", class: className }, label);
  node.disabled = disabled;
  node.addEventListener("click", onClick);
  return node;
}
var shorten = (text, max) => text.length > max ? `${text.slice(0, max - 1)}\u2026` : text;
var roleClass = (index) => `role-${index % ROLE_COLOURS}`;

// src/shared/agent-profile/universe/profile-solar-layout.ts
var SOLAR_VIEW_SIZE = 1e3;
var CENTER = SOLAR_VIEW_SIZE / 2;
var SUN_RADIUS = 48;
var SINGLE_RING = [290];
var TWO_RINGS = [235, 375];
var SINGLE_RING_MAX_PROFILES = 8;
var ROLE_ARC_RADIUS = 488;
var PLANET_MIN = 10;
var PLANET_MAX = 52;
var PLANET_EQUAL = 26;
var SATELLITE_MIN = 3;
var SATELLITE_MAX = 10;
var SATELLITE_EQUAL = 5;
var SATELLITE_GAP = 5;
var LABEL_GAP = 10;
var SATELLITES_PER_PLANET = 12;
var SATELLITE_BUDGET = 240;
var ROLE_GAP_SLOTS = 0.5;
var round = (value) => Math.round(value * 10) / 10;
var polar = (radius, angle) => ({
  x: round(CENTER + radius * Math.cos(angle)),
  y: round(CENTER + radius * Math.sin(angle))
});
function areaRadius(value, max, min, top) {
  if (value === null || value <= 0 || max <= 0) {
    return min;
  }
  return round(Math.max(min, top * Math.sqrt(value / max)));
}
function arcPath(radius, start, end) {
  const from = polar(radius, start);
  const to = polar(radius, end);
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${from.x} ${from.y} A ${radius} ${radius} 0 ${large} 1 ${to.x} ${to.y}`;
}
function satelliteDrafts(profile) {
  const drafts = profile.plugins.map((plugin) => ({
    kind: "plugin",
    plugin,
    weight: plugin.tokens
  }));
  if (profile.mcp && profile.mcp.count > 0) {
    drafts.push({
      kind: "mcp",
      count: profile.mcp.count,
      tokens: profile.mcp.tokens,
      weight: profile.mcp.tokens
    });
  }
  return drafts;
}
function layoutSolarSystem(universe) {
  const profiles2 = universe.roles.flatMap((role) => role.profiles);
  const count = profiles2.length;
  const orbits = count <= SINGLE_RING_MAX_PROFILES ? SINGLE_RING : TWO_RINGS;
  const gaps = universe.roles.length > 1 ? universe.roles.length * ROLE_GAP_SLOTS : 0;
  const slot = count > 0 ? 2 * Math.PI / (count + gaps) : 0;
  const chord = count > 1 ? 2 * orbits[0] * Math.sin(Math.min(Math.PI, slot * orbits.length) / 2) : Infinity;
  const room = Math.max(PLANET_MIN + 2, chord / 2 - 2);
  const satelliteTop = Math.max(SATELLITE_MIN, Math.min(SATELLITE_MAX, room / 5));
  const planetTop = Math.max(
    PLANET_MIN,
    Math.min(PLANET_MAX, room - 2 * satelliteTop - SATELLITE_GAP)
  );
  const planetEqual = Math.min(PLANET_EQUAL, planetTop);
  const maxProfile = Math.max(0, ...profiles2.map((profile) => profile.tokens?.total ?? 0));
  const maxSatellite = Math.max(
    0,
    ...profiles2.flatMap((profile) => satelliteDrafts(profile).map((draft) => draft.weight ?? 0))
  );
  let budget = SATELLITE_BUDGET;
  let cursor = -Math.PI / 2;
  let position = 0;
  const roles = universe.roles.map((role, index) => {
    const startAngle = cursor;
    if (universe.roles.length > 1) {
      cursor += slot * ROLE_GAP_SLOTS;
    }
    const planets = role.profiles.map((profile) => {
      const angle = cursor + slot / 2;
      cursor += slot;
      const orbit = orbits[position % orbits.length];
      position += 1;
      const r = universe.weighed ? areaRadius(profile.tokens?.total ?? null, maxProfile, PLANET_MIN, planetTop) : planetEqual;
      const center = polar(orbit, angle);
      const drafts = universe.weighed ? satelliteDrafts(profile) : [];
      const allowed = Math.max(0, Math.min(SATELLITES_PER_PLANET, budget));
      const shown = drafts.length > allowed ? drafts.slice(0, Math.max(0, allowed - 1)) : drafts;
      const hidden = drafts.length - shown.length;
      const more = hidden > 0 && allowed > 0;
      budget -= shown.length + (more ? 1 : 0);
      const distance = r + SATELLITE_GAP + satelliteTop;
      const total = shown.length + (more ? 1 : 0);
      const place = (slotIndex) => {
        const around = angle + 2 * Math.PI * slotIndex / Math.max(1, total);
        return {
          x: round(center.x + distance * Math.cos(around)),
          y: round(center.y + distance * Math.sin(around))
        };
      };
      const satellites = shown.map((draft, slotIndex) => {
        const radius = areaRadius(draft.weight, maxSatellite, SATELLITE_MIN, satelliteTop);
        const point = place(slotIndex);
        return draft.kind === "plugin" ? { kind: "plugin", plugin: draft.plugin, r: radius, ...point } : { kind: "mcp", count: draft.count, tokens: draft.tokens, r: radius, ...point };
      });
      if (more) {
        satellites.push({
          kind: "more",
          count: hidden,
          r: Math.min(SATELLITE_EQUAL, satelliteTop),
          ...place(shown.length)
        });
      }
      const reach = r + (satellites.length > 0 ? SATELLITE_GAP + 2 * satelliteTop : 0) + LABEL_GAP;
      return {
        profileId: profile.id,
        name: profile.name,
        r,
        orbit,
        angle: round(angle * 1e3) / 1e3,
        ...center,
        label: { x: center.x, y: round(center.y + reach) },
        satellites,
        hiddenPlugins: hidden
      };
    });
    const endAngle = cursor;
    return {
      key: role.key,
      label: role.label,
      index,
      startAngle,
      endAngle,
      arc: arcPath(
        ROLE_ARC_RADIUS,
        startAngle + 0.01,
        Math.max(startAngle + 0.02, endAngle - 0.01)
      ),
      planets
    };
  });
  return {
    size: SOLAR_VIEW_SIZE,
    center: { x: CENTER, y: CENTER },
    sunRadius: SUN_RADIUS,
    orbits: [...orbits],
    showLabels: orbits === SINGLE_RING,
    roles,
    dividers: roles.length > 1 ? roles.map((role) => ({
      from: polar(SUN_RADIUS + 8, role.startAngle),
      to: polar(ROLE_ARC_RADIUS, role.startAngle)
    })) : []
  };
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
      fromPlugin: (plugin) => `Per Name verglichen mit dem Plugin ${plugin}; neu kopieren \xFCbernimmt diese Konfiguration`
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
      fromPlugin: (plugin) => `Compared by name with plugin ${plugin}; copying again takes that config`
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

// fork-plugins/agent-profile-editor/src/solar-messages-de.ts
var SOLAR_DE = {
  title: "Profil-Sonnensystem",
  svgLabel: "Profil-Sonnensystem: Rollen als Sektoren, Profile als Planeten, Plugins als Monde",
  sun: {
    profiles: (n) => `${n} ${plural(n, "Profil", "Profile")}`,
    hint: "Planet ausw\xE4hlen"
  },
  planetLabel: (name, role, weight) => `${name}, ${role}, ${weight}`,
  satellites: {
    more: (n) => `+${n} weitere`
  },
  legend: {
    title: "So liest du die Grafik",
    area: "Die Fl\xE4che von Planet und Mond ist das Kontextgewicht.",
    roles: "Jede Rolle ist ein farbiger Sektor um die Sonne.",
    shared: "Mond mit Ring: ein Plugin, das zwei oder mehr Profile teilen.",
    synced: "Grauer Mond: von deiner Organisation synchronisiert; ein Profil mit Plugin-Liste l\xE4dt es nur, wenn es das Plugin nennt, ein Pflicht-Plugin immer.",
    mcp: "Bernsteinfarbener Mond: MCP-Server, ein Pauschalwert.",
    pending: "Gestrichelter Mond: wird noch gemessen oder ist nicht gemessen."
  },
  list: "Profile",
  card: {
    close: "Schlie\xDFen",
    role: "Rolle"
  },
  noFrame: "Dieses Panel braucht die Orca-Desktop-App."
};

// fork-plugins/agent-profile-editor/src/solar-messages-en.ts
var SOLAR_EN = {
  title: "Profile solar system",
  svgLabel: "Profile solar system: roles as sectors, profiles as planets, plugins as satellites",
  sun: {
    profiles: (n) => `${n} ${plural(n, "profile", "profiles")}`,
    hint: "Pick a planet"
  },
  planetLabel: (name, role, weight) => `${name}, ${role}, ${weight}`,
  satellites: {
    more: (n) => `+${n} more`
  },
  legend: {
    title: "How to read it",
    area: "Planet and satellite area is context weight.",
    roles: "Each role is a coloured sector around the sun.",
    shared: "Ringed satellite: a plugin shared by two or more profiles.",
    synced: "Grey satellite: synced by your organization; a profile with a plugin list loads it only when it names it, a required one always.",
    mcp: "Amber satellite: MCP servers, a flat estimate.",
    pending: "Dashed satellite: still measuring or not measured."
  },
  list: "Profiles",
  card: {
    close: "Close",
    role: "Role"
  },
  noFrame: "This panel needs the Orca desktop app."
};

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

// fork-plugins/agent-profile-editor/src/solar-catalogs.ts
var frameLocale = () => globalThis.orca?.locale ?? globalThis.navigator?.language;
var frameCatalogLocale = () => catalogLocale(frameLocale());
var formatTokens = (tokens, locale2) => new Intl.NumberFormat(locale2).format(Math.round(tokens));
var S = localizedCatalog({ en: SOLAR_EN, de: SOLAR_DE }, frameLocale);
var M = localizedCatalog({ en: MESSAGES_EN, de: MESSAGES_DE }, frameLocale);
var U = localizedCatalog(
  { en: UNIVERSE_EN, de: UNIVERSE_DE },
  frameLocale
);
var findingText = (finding) => agentProfilePreflightText(finding, U.finding);
var startFailureText = (answer) => profileStartFailureText(answer, U.start);

// fork-plugins/agent-profile-editor/src/solar-store.ts
var READ_TIMEOUT_MS = 45e3;
var START_TIMEOUT_MS = 12e4;
var host = globalThis.orca;
var state = {
  load: { status: "loading" },
  selected: null,
  hovered: null,
  start: { status: "idle" },
  editorHint: null
};
var readGate = createLatestGate();
var startGuard = createStartGuard();
var locale = () => host?.locale ?? navigator.language;
var redraw = () => {
};
function onStateChange(render2) {
  redraw = render2;
}
var render = () => redraw();
function profiles(view) {
  return view.universe.roles.flatMap((role) => role.profiles.map((profile) => ({ profile, role })));
}
function weightText(profile) {
  if (profile.tokens === null) {
    return U.unknownWeight;
  }
  const prefix = profile.lowerBound ? `${U.atLeast} ` : "";
  return U.tokens(`${prefix}${formatTokens(profile.tokens.total, locale())}`);
}
async function refresh() {
  if (!host) {
    return;
  }
  const isLatest = readGate.begin();
  let answer;
  try {
    answer = await host.plugin.request("universe.read", {}, { timeoutMs: READ_TIMEOUT_MS });
  } catch (error) {
    answer = { ok: false, error: failureFromPanelRequestError(error) };
  }
  if (!isLatest()) {
    return;
  }
  isLatest.settle();
  if (answer.ok) {
    state.load = { status: "ready", view: answer.view };
    const ids = new Set(profiles(answer.view).map(({ profile }) => profile.id));
    if (state.selected !== null && !ids.has(state.selected)) {
      select(null);
    }
  } else if (state.load.status !== "ready") {
    state.load = { status: "failed", error: answer.error };
  }
  render();
}
function select(profileId) {
  state.selected = profileId;
  state.editorHint = null;
  if (state.start.status !== "starting") {
    state.start = { status: "idle" };
  }
}
async function startProfile(profile) {
  const { load } = state;
  if (!host || load.status !== "ready" || state.start.status === "starting") {
    return;
  }
  const { fingerprint } = load.view.workspace;
  if (fingerprint === null) {
    return;
  }
  const ticket = startGuard.begin();
  if (!ticket) {
    return;
  }
  state.start = { status: "starting", profileId: profile.id };
  render();
  let answer;
  try {
    answer = await host.plugin.request(
      "universe.start",
      { profileId: profile.id, expectedDigest: profile.digest, fingerprint },
      { timeoutMs: START_TIMEOUT_MS }
    );
  } catch (error) {
    answer = {
      ok: false,
      code: "runtime_failed",
      message: "",
      error: failureFromPanelRequestError(error)
    };
  }
  ticket.finish();
  if (!ticket.isCurrent()) {
    return;
  }
  state.start = answer.ok ? { status: "started", profileId: profile.id } : { status: "failed", profileId: profile.id, answer };
  render();
  if (!answer.ok && ["stale", "unknown", "workspace_changed", "no_workspace"].includes(answer.code)) {
    void refresh();
  }
}
async function openInEditor(profileId) {
  if (!host) {
    return;
  }
  try {
    const answer = await host.plugin.request(
      "universe.openEditor",
      { profileId },
      { timeoutMs: 2e4 }
    );
    state.editorHint = { profileId, opened: answer.opened };
  } catch {
    state.editorHint = { profileId, opened: false };
  }
  render();
}
function resetForWorkspaceChange() {
  startGuard.reset();
  select(null);
  state.start = { status: "idle" };
  state.load = { status: "loading" };
  render();
  void refresh();
}

// fork-plugins/agent-profile-editor/src/solar-draw.ts
var LABEL_CHARS = 14;
function satelliteClass(satellite) {
  if (satellite.kind === "mcp") {
    return "sat sat-mcp";
  }
  if (satellite.kind === "more") {
    return "sat sat-more";
  }
  const { plugin } = satellite;
  if (plugin.state === "pending") {
    return "sat sat-pending";
  }
  if (plugin.state === "failed" || plugin.state === "unmeasurable") {
    return "sat sat-failed";
  }
  if (plugin.synced) {
    return "sat sat-synced";
  }
  return plugin.shared ? "sat sat-shared" : "sat";
}
function satelliteTitle(satellite) {
  if (satellite.kind === "more") {
    return S.satellites.more(satellite.count);
  }
  if (satellite.kind === "mcp") {
    return U.card.mcpEstimated(satellite.count, formatTokens(satellite.tokens, locale()));
  }
  const { plugin } = satellite;
  const parts = [plugin.name];
  if (plugin.tokens !== null) {
    parts.push(U.tokens(formatTokens(plugin.tokens, locale())));
  } else if (plugin.state === "pending") {
    parts.push(U.badge.measuring);
  } else if (plugin.state !== "unknown") {
    parts.push(U.badge.failed);
  }
  if (plugin.synced) {
    parts.push(U.badge.synced);
  } else if (plugin.shared) {
    parts.push(U.badge.shared(plugin.sharedCount));
  }
  return parts.join(" \xB7 ");
}
function drawPlanet(planet, roleIndex, profile, roleName, layout) {
  const group = svg("g", {
    class: `planet ${roleClass(roleIndex)}${state.selected === planet.profileId ? " selected" : ""}`,
    tabindex: 0,
    role: "button",
    "aria-label": S.planetLabel(planet.name, roleName, weightText(profile))
  });
  for (const satellite of planet.satellites) {
    group.append(
      svg("line", {
        class: "tether",
        x1: planet.x,
        y1: planet.y,
        x2: satellite.x,
        y2: satellite.y
      })
    );
  }
  const body = svg("circle", { class: "body", cx: planet.x, cy: planet.y, r: planet.r });
  const title = svg("title");
  title.textContent = `${planet.name} \xB7 ${weightText(profile)}`;
  body.append(title);
  group.append(body);
  for (const satellite of planet.satellites) {
    const dot = svg("circle", {
      class: satelliteClass(satellite),
      cx: satellite.x,
      cy: satellite.y,
      r: satellite.r
    });
    const tip = svg("title");
    tip.textContent = satelliteTitle(satellite);
    dot.append(tip);
    group.append(dot);
  }
  if (layout.showLabels) {
    const label = svg("text", {
      class: "label",
      x: planet.label.x,
      y: planet.label.y,
      "text-anchor": "middle",
      "dominant-baseline": "hanging"
    });
    label.textContent = shorten(planet.name, LABEL_CHARS);
    group.append(label);
  }
  const choose = () => {
    select(state.selected === planet.profileId ? null : planet.profileId);
    render();
  };
  group.addEventListener("click", choose);
  group.addEventListener("keydown", (event) => {
    const key = event.key;
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      choose();
    }
  });
  const hover = (id) => () => {
    state.hovered = id;
    updateSun();
  };
  group.addEventListener("mouseenter", hover(planet.profileId));
  group.addEventListener("mouseleave", hover(null));
  group.addEventListener("focus", hover(planet.profileId));
  group.addEventListener("blur", hover(null));
  return group;
}
var sunText = null;
function updateSun() {
  if (!sunText || state.load.status !== "ready") {
    return;
  }
  const all = profiles(state.load.view);
  const id = state.hovered ?? state.selected;
  const found = all.find(({ profile }) => profile.id === id);
  if (found) {
    sunText.name.textContent = shorten(found.profile.name, 12);
    sunText.weight.textContent = weightText(found.profile);
  } else {
    sunText.name.textContent = S.sun.profiles(all.length);
    sunText.weight.textContent = all.length > 0 ? S.sun.hint : "";
  }
}
function drawSystem(view) {
  const layout = layoutSolarSystem(view.universe);
  const root2 = svg("svg", {
    viewBox: `0 0 ${layout.size} ${layout.size}`,
    role: "group",
    "aria-label": S.svgLabel,
    class: "system"
  });
  for (const orbit of layout.orbits) {
    root2.append(
      svg("circle", { class: "orbit", cx: layout.center.x, cy: layout.center.y, r: orbit })
    );
  }
  for (const divider of layout.dividers) {
    root2.append(
      svg("line", {
        class: "divider",
        x1: divider.from.x,
        y1: divider.from.y,
        x2: divider.to.x,
        y2: divider.to.y
      })
    );
  }
  for (const role of layout.roles) {
    const arc = svg("path", { class: `role-arc ${roleClass(role.index)}`, d: role.arc });
    const tip = svg("title");
    tip.textContent = role.label ?? U.unnamedRole;
    arc.append(tip);
    root2.append(arc);
  }
  root2.append(
    svg("circle", { class: "sun", cx: layout.center.x, cy: layout.center.y, r: layout.sunRadius })
  );
  const name = svg("text", {
    class: "sun-name",
    x: layout.center.x,
    y: layout.center.y - 4,
    "text-anchor": "middle"
  });
  const weight = svg("text", {
    class: "sun-weight",
    x: layout.center.x,
    y: layout.center.y + 26,
    "text-anchor": "middle"
  });
  sunText = { name, weight };
  const byId = new Map(profiles(view).map((item) => [item.profile.id, item]));
  for (const role of layout.roles) {
    for (const planet of role.planets) {
      const item = byId.get(planet.profileId);
      if (item) {
        root2.append(
          drawPlanet(planet, role.index, item.profile, role.label ?? U.unnamedRole, layout)
        );
      }
    }
  }
  root2.append(name, weight);
  updateSun();
  return root2;
}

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

// fork-plugins/agent-profile-editor/src/solar-parts.ts
function weightsNote(view) {
  const { weights } = view;
  if (weights.status === "workspace") {
    return null;
  }
  if (weights.status === "account-only") {
    return el(
      "p",
      { class: "note" },
      `${M.weight.accountOnly[weights.reason]} ${M.weight.mcpJsonNote}`
    );
  }
  return el(
    "p",
    { class: "note warning" },
    `${M.weight.unavailable[weights.error.kind]} ${U.weights.unavailable}`
  );
}
function legend() {
  return el(
    "details",
    { class: "legend" },
    el("summary", {}, S.legend.title),
    el(
      "ul",
      {},
      el("li", {}, S.legend.area),
      el("li", {}, S.legend.roles),
      el("li", {}, S.legend.shared),
      el("li", {}, S.legend.synced),
      el("li", {}, S.legend.mcp),
      el("li", {}, S.legend.pending)
    )
  );
}
function profileList(view) {
  const list = el("div", { class: "list", role: "list", "aria-label": S.list });
  view.universe.roles.forEach((role, index) => {
    list.append(el("div", { class: `list-role ${roleClass(index)}` }, role.label ?? U.unnamedRole));
    for (const profile of role.profiles) {
      const row = button(
        "",
        () => {
          select(state.selected === profile.id ? null : profile.id);
          render();
        },
        `list-row${state.selected === profile.id ? " selected" : ""}`
      );
      row.setAttribute("role", "listitem");
      row.append(
        el("span", { class: "list-name" }, profile.name),
        el("span", { class: "muted" }, weightText(profile))
      );
      list.append(row);
    }
  });
  return list;
}
function startResult(profileId) {
  const { start } = state;
  if (start.status === "started" && start.profileId === profileId) {
    return el("p", { class: "note success" }, U.start.started);
  }
  if (start.status !== "failed" || start.profileId !== profileId) {
    return null;
  }
  const { answer } = start;
  const text = startFailureText(answer);
  const findings = "findings" in answer ? answer.findings ?? [] : [];
  return el(
    "div",
    { class: "note danger" },
    el("strong", {}, U.start.failedTitle),
    el("p", {}, text),
    findings.length > 0 ? el("p", { class: "muted" }, U.start.findings) : null,
    ...findings.map((finding) => el("p", { class: "small" }, findingText(finding)))
  );
}
function card(view, profile, role) {
  const decision = decideProfileStart({
    entry: { accountLinked: profile.accountLinked },
    expectedDigest: profile.digest,
    currentDigest: profile.digest,
    host: view.workspace.host
  });
  const starting = state.start.status === "starting" && state.start.profileId === profile.id;
  const origin = profile.accountLinked ? U.badge.account : U.badge[profile.origin];
  const plugins = el("ul", { class: "plugins" });
  if (profile.plugins.length === 0) {
    plugins.append(
      el(
        "li",
        { class: "muted" },
        profile.implicitPlugins ? U.card.implicitPlugins : U.card.noPlugins
      )
    );
  }
  for (const plugin of profile.plugins) {
    plugins.append(el("li", {}, satelliteTitle({ kind: "plugin", plugin, r: 0, x: 0, y: 0 })));
  }
  if (profile.mcp && profile.mcp.count > 0) {
    plugins.append(
      el(
        "li",
        { class: "warning-text" },
        U.card.mcpEstimated(profile.mcp.count, formatTokens(profile.mcp.tokens, locale()))
      )
    );
  }
  return el(
    "section",
    {
      class: `card ${roleClass(view.universe.roles.indexOf(role))}`,
      "aria-label": profile.name
    },
    el(
      "div",
      { class: "card-head" },
      el("h2", {}, profile.name),
      el("span", { class: "badge" }, origin),
      button(
        S.card.close,
        () => {
          select(null);
          render();
        },
        "ghost"
      )
    ),
    el(
      "p",
      { class: "muted small" },
      `${S.card.role}: ${role.label ?? U.unnamedRole} \xB7 ${weightText(profile)}`
    ),
    profile.description ? el("p", {}, profile.description) : null,
    button(
      starting ? U.start.starting : U.start.button(view.workspace.label ?? "\u2026"),
      () => void startProfile(profile),
      "primary",
      decision.kind === "refuse" || state.start.status === "starting"
    ),
    decision.kind === "refuse" ? el("p", { class: "warning-text small" }, U.start.refused[decision.code]) : null,
    startResult(profile.id),
    button(
      profile.editable ? U.editor.open : U.editor.view,
      () => void openInEditor(profile.id),
      "outline"
    ),
    state.editorHint?.profileId === profile.id && !state.editorHint.opened ? el("p", { class: "muted small" }, U.editor.hint) : null,
    el("h3", {}, U.card.brings),
    plugins
  );
}

// fork-plugins/agent-profile-editor/src/solar-panel.ts
var POLL_MS = 3e3;
var root = document.getElementById("root") ?? document.body;
function drawPanel() {
  document.documentElement.lang = frameCatalogLocale();
  document.title = S.title;
  const { load } = state;
  if (!host) {
    root.replaceChildren(el("p", { class: "note warning" }, S.noFrame));
    return;
  }
  if (load.status === "loading") {
    root.replaceChildren(el("p", { class: "muted", role: "status" }, U.loading));
    return;
  }
  if (load.status === "failed") {
    const missing = load.error.kind === "refused" && load.error.detail === "method_not_found";
    root.replaceChildren(
      el("p", { class: "note danger" }, missing ? U.methodMissing : U.loadFailed[load.error.kind]),
      button(U.retry, () => void refresh(), "outline")
    );
    return;
  }
  const { view } = load;
  const toolbar = el(
    "div",
    { class: "toolbar" },
    el("h1", {}, S.title),
    button(U.refresh, () => void refresh(), "ghost")
  );
  if (view.universe.roles.length === 0) {
    root.replaceChildren(
      toolbar,
      el("p", { class: "muted" }, `${U.empty.title}. ${U.empty.description}`)
    );
    return;
  }
  const selected = profiles(view).find(({ profile }) => profile.id === state.selected);
  root.replaceChildren(
    toolbar,
    weightsNote(view) ?? "",
    drawSystem(view),
    selected ? card(view, selected.profile, selected.role) : "",
    legend(),
    profileList(view)
  );
}
onStateChange(drawPanel);
drawPanel();
void refresh();
if (host) {
  setInterval(() => {
    const { load } = state;
    if (load.status === "ready" && load.view.universe.polling && document.visibilityState === "visible" && !readGate.busy()) {
      void refresh();
    }
  }, POLL_MS);
  let seen;
  host.on("workspace.changed", ({ context }) => {
    const workspace = context ? `${context.workspaceId ?? ""}|${context.branch}|${context.displayName}` : "";
    const moved = seen !== void 0 && seen !== workspace;
    seen = workspace;
    if (moved) {
      resetForWorkspaceChange();
    }
  });
}
