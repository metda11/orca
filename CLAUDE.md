# CLAUDE.md

Fork von `stablyai/orca` (INNONAV, `metda11/orca`). Die Projektregeln stehen in
[`AGENTS.md`](./AGENTS.md) und gelten unverändert. Diese Datei ergänzt nur, was der Fork
zusätzlich braucht.

## Arbeitsstand (GitHub Issues)

Board: GitHub Issues

Offene Arbeit dieses Repos steht in den Issues von metda11/orca; Unterordner als Label
`pfad:<ordner>`. Sessionstart: `/board-next`. Neue Punkte, Übergabe, Abschluss: `/board-write`.
PRs verweisen mit `Refs #<n>`, nie mit `Closes`/`Fixes`/`Resolves`. Keine lokalen Todos daneben.

## Arbeitsplatz-Check

Soll-Liste und Allowlist der Fixes für `orca vm env doctor`: [docs/workstation-requirements.md](docs/workstation-requirements.md). INNONAV-Inhalte der Liste gehören nicht ins Repo (Upstream-tauglich bleiben).

## Lokal starten und prüfen

- `.\start.ps1`: baut und startet den Fork (Dev-Profil `%APPDATA%\orca-dev`; `-Mode Packaged` für die gebaute App).
- `.\check.ps1`: Typecheck und Tests der Fork-Bereiche (Agent-Profile, Claude-Plugins, Automations, unsere RPC-Teile, Settings, Profil-Editor-Plugin mit Bundle-Check). Vitest immer mit `--exclude '.claude/**'`. Neue Fork-Verzeichnisse dort in der Testliste ergänzen.

## Start-Picker für Agent-Profile

Nutzerdoku zu Profilen, Picker, Editor, Universum, Sonnensystem und Automations: [docs/agent-profiles.md](docs/agent-profiles.md). Wer am Verhalten etwas ändert, zieht sie mit nach.

Der Picker (`src/renderer/src/components/agent-profile/`) hängt an vier Upstream-Stellen: `use-tab-agent-menu-launch.ts` (Wrapper `useProfileStartChoice` und `...pickedProfileLaunchArgs()` in den Launch-Args), `agent-tab-shortcut-launch.ts` und `FloatingTerminalWindowControls.tsx` (Schnellstarts: Launch in `startAgentWithProfileChoice` gewickelt, ebenfalls mit `...pickedProfileLaunchArgs()`) und `main.tsx` (Host). Schnellstarts fragen nur, wenn Claude ohnehin als Terminal startet (keine Chat-Präferenz), und lassen sich im Picker abschalten (`profile-quick-start-opt-out.ts`, localStorage; die Menüstarts fragen immer, dort ist der Schalter zurückzunehmen). Er trägt die Profil-ID über einen synchronen Scope (`profile-start-scope.ts`) in den Start: im Upstream-Sync prüfen, dass `runLaunch` die Args weiter synchron baut, sonst startet Claude ohne Profil (der Scope warnt dann per Toast). Die Texte stehen in `en.json` und `de.json` (Block `agentProfile.*`, deutsche Begriffe nach `config/i18n-german.md`; Prüfung `pnpm run verify:localization-catalog`), Details im CHANGELOG.

Weg der Profil-ID vom Tab-Start nach Main (#61, Entscheidung: gebündelt statt Hook `agent.launch.before`): `launch-agent-in-new-tab.ts` legt sie über `profilePlan.spawnEnv` (`launch-agent-tab-profile.ts`) als reservierten Env-Schlüssel `ORCA_FORK_AGENT_PROFILE_ID` in `pendingStartup.env` (nie in `launchConfig.agentEnv`; Helfer in `src/shared/agent-profile/agent-profile-spawn-carrier.ts`), Upstreams `env` trägt ihn bis `pty:spawn`, und `runPtyIpcSpawn` (`spawn-run.ts`) nimmt ihn als Erstes heraus und schreibt die Profildateien (`agent-profile-pty-spawn.ts`). Die Profil-Args setzt die Fork-Funktion `resolveAgentStartupPlanInputsWithProfile` vor die übrigen; `agent-startup-plan-inputs.ts` bleibt Upstream. `terminal.create` lehnt den Schlüssel ab (Stolperdraht in `resolveAgentTerminalCreateOptions`). Im Upstream-Sync prüfen: `paneEnv` übernimmt `paneStartup.env` und `paneIdentityEnv` trägt die Fork-Zeile (`pane-connection-context.ts`, Neustarts derselben Sitzung), `buildPaneTransportOptions` übergibt `env: session.paneEnv` (`pane-transport-options.ts`), `spawnIpcPty` reicht `env` durch, `startupNeedsWindowSpawn` ist für Profil-Tabs true (heute über `telemetry`; fällt das weg, dort `startup.env?.ORCA_FORK_AGENT_PROFILE_ID !== undefined` ergänzen, sonst scheitert der Start am Stolperdraht). Die Tests `launch-agent-in-new-tab-profile`, `pty-spawn-env-carriage` und `agent-profile-pty-spawn` werden dann rot. Der Profil-Schritt läuft vor dem Preflight und löst die PTY-Shell darum selbst auf (`agent-profile-spawn-runtime.ts`, #122: eine WSL-Shell auf Windows-Pfad wird vor dem Schreiben abgelehnt); im Sync prüfen, dass `resolvePtySpawnStartupTarget` für den Fenster-Spawn weiter `resolveLocalPtyOptions` mit gesendeter Projekt-Runtime, `shellOverride` und Settings nimmt und eine Runtime mit Reparaturbedarf dort weiter scheitert (der Profil-Schritt wirft denselben Fehler vorher; `plannedPty` und Settings-Snapshot: #143).

## Profil-Editor (Orca-Plugin)

Der Editor ist ein Plugin-Panel in `fork-plugins/agent-profile-editor/` (Laden, Installieren, Neu-Bauen, Grenzen: dessen [README](fork-plugins/agent-profile-editor/README.md)). Die Regeln (Bearbeitbarkeit, Kopie, Entwurf, Schalterzeilen, Balken, Tipp) sind reine Funktionen in `src/shared/agent-profile/editor/`; Panel und Worker bündeln sie per esbuild. Main kennt nur zwei RPC-Methoden: `claudePlugins.profileEditorCatalog` und `claudePlugins.profileEditorSave` (Fork-Datei `agent-profile-editor-methods.ts`, Spread in `CLAUDE_PLUGIN_METHODS`). MCP-Configs verlassen Main nie (das Panel sieht nur Namen, es persistiert Entwürfe im Plugin-Speicher).

- MCP-Server im strikten Scope (#70, Entscheidung: Kopie statt Verweis): Das Panel schickt je Servername nur die Quelle (`mcpServerSources`: workspace/plugin/new, `agent-profile-mcp-sources.ts`); Main liest und kopiert die Config beim Speichern (`agent-profile-mcp-copy.ts`, `${CLAUDE_PLUGIN_ROOT}` wird zum Plugin-Ordner, Schlüssel `plugin_<plugin>_<server>` hält die Tool-Namen gleich). Neue Server: `env`/`headers` nur als `${VAR}`-Verweise, ebenso ein am Namen erkanntes Token in Argumenten (`--api-key`) und URL-Query (`api_key`), Main prüft selbst (`checkNewMcpServerConfig`), das Formular liegt in einem nicht persistierten Atom. Der Worker lässt nur Quellordner offener lokaler Workspaces durch (`editor-save-request.ts`).

- Nach jeder Änderung an `fork-plugins/agent-profile-editor/src/` oder `src/shared/agent-profile/editor/` das Bundle neu bauen und `dist/` mitcommitten (`check.ps1` prüft per `build.mjs --check`). Texte in `src/messages-en.ts`/`-de.ts` und `src/universe-messages-en.ts`/`-de.ts`, gewählt nach `env.locale` (`src/locale.ts`), dazu `src/solar-messages-en.ts`/`-de.ts` für das Sonnensystem (HTML-Panel, gewählt nach `window.orca.locale` in `src/solar-catalogs.ts`); jeden Text in beiden Katalogen pflegen (`test/message-catalogs.test.ts` im Plugin prüft gleiche Form; `src/` darf das Plugin nicht importieren, darum läuft der Test in `check.ps1` mit `vitest --root` des Plugins).
- Der Worker erreicht Main über `<userData>/orca-runtime.json` und den NDJSON-Socket (`src/runtime-rpc.ts`, eigener Minimalclient; der CLI-Client zieht zod und Maschinenpfade ins Bundle). Das ist keine dokumentierte Plugin-API. Der Auth-Token bleibt im Worker: nie loggen, speichern oder ans Panel geben.
- Beim Upstream-Sync prüfen: Format von `orca-runtime.json`, NDJSON-Umschlag und Admission (`src/cli/runtime/connection/transport.ts`), die Lazy-Gruppe `claudePlugins.`, das Routing von `usage.call` mit `claudeUsage:getProfileLoadout`, Mindestversion und Komponenten des Plugin-UI (`docs/reference/plugin-declarative-ui.md`), Pfade `resources/plugins/declarative/orca-runtime.mjs` und `orca-testing.mjs` (die `vitest.config.mts` des Plugins löst `orca` dorthin auf). `rpc-params-catalog.generated.ts` bei Konflikt neu erzeugen (`pnpm run generate:rpc-params-catalog`), nicht von Hand mergen.
- Die vom Editor berührten Upstream-Dateien (mit Zeilenzahl) stehen im CHANGELOG-Eintrag zum Editor; beim Sync dort prüfen.
- Sprung aus dem Picker ("Edit profiles"): Main hält das markierte Profil einmalig (60 s, `src/main/claude/agent-profile/profile-editor-target.ts`, IPC in `src/main/ipc/plugins/profile-editor-target-ipc.ts`), der Worker holt es per `claudePlugins.profileEditorTakeTarget`; ein offenes Panel stößt Main über `panelBridge.onWorkerPost` mit `editor.focusProfile` an. Beim Sync prüfen, dass `onWorkerPost` noch an offene Panels zustellt.
- Der Entwurf beim Schließen des Panels bleibt im Plugin-Speicher (`persist: 'plugin'`); `draftBaseState` erkennt ein inzwischen geändertes oder gelöschtes Basisprofil.
- Arbeitsbereichs-Server aus der `.mcp.json` kopiert der Editor nur nach Freigabe in Claude für genau diesen Ordner (#126); freigeben können nur Dateien, die das Repository nicht liefert (Regel `claude-mcpjson-approval.ts`, Main-Prüfung `agent-profile-mcp-approval.ts`). Ändert Claude Code Schlüssel oder Ablageort der Freigabe (settings-reference: `enabledMcpjsonServers`, `enableAllProjectMcpServers`, `disabledMcpjsonServers`), beide nachziehen.

## Profil-Universum (zweites Panel desselben Plugins)

Die Flächenkarte (Rolle, Profil, Plugin; Fläche = Gewicht) ist das Panel `universe` in `fork-plugins/agent-profile-editor/` (kein eigenes Plugin: ein Worker, ein `dist/`; Nutzung und Grenzen im [README](fork-plugins/agent-profile-editor/README.md#profile-universe)). Die Regeln sind reine Funktionen in `src/shared/agent-profile/universe/` (Gruppierung, Teilen, Layout, Start-Entscheidung `decideProfileStart`); die Worker-Anfragen mit eingespeisten Abhängigkeiten in `src/cli/agent-profile-editor-client/universe-requests.ts`. Entscheidungen:

- Ein Plugin kann keinen linken Sidebar-Eintrag beitragen (`sidebarCards` ist reserviert), darum rechte Activity-Bar. Kein freies SVG im Components-Panel: die Sonnensystem-Grafik ist darum das dritte Panel `solar` als **HTML-Panel** (`ui: html`, `src/solar-panel.ts` + `.html`, Geometrie `profile-solar-layout.ts`). Es nutzt dieselben Worker-Anfragen (`universe.read/start/openEditor`) über `window.orca.plugin.request` und importiert nie `orca`/`orca-api.ts` (nur Typen), sonst bricht das Bundle im Frame.
- Start aus der Karte: eigene RPC-Methode `claudePlugins.profileStart` (`agent-profile-map-start.ts`, in `AGENT_PROFILE_EDITOR_METHODS`). Sie nutzt `resolveAgentProfileLaunchRequest` (auch von Automations genutzt: Dateien schreiben und Preflight vor dem Terminal) und `createTerminal`. Der Start vergibt `tabId`/`leafId` selbst und gibt den daraus gebildeten `paneKey` an den Run-Record (sonst kein Profil-Chip und keine Sitzungsbindung); der Tab startet mit `presentation: 'focused'` und `agentLaunchViewer: 'focus-in-workspace'` (gewählt nur, solange das Fenster den Workspace noch zeigt; ein reiner Focused-Reveal holte das Fenster zurück, wenn die Person während des Starts gewechselt hat). Host-`agent.launch` kennt kein Profil, ein Hook umginge Preflight und Run-Record. Jede Ablehnung passiert vor dem ersten Schreiben; kein Pfad startet Claude ohne Profil. Der Pfad ist nicht der Picker-Pfad und bleibt ein eigener (#61 hat nur den Transport des Picker-Pfads gebündelt).
- Preflight-Vorschau der Karte: `claudePlugins.profilePreflight` (`agent-profile-map-preflight.ts`, gleiche Workspace-Auflösung `resolveMapWorkspace` und gleicher Preflight wie der Start, schreibt nichts). Ein Fehler-Befund sperrt Start vorab; ist die Vorschau nicht erreichbar, bleibt Start offen, denn der Start prüft selbst. Zentralordner-Warnungen kommen als `warnings` im Editor-Katalog mit (nur Pfade und Dateinamen).
- Der Worker gibt dem Panel nie die rohe Workspace-ID, nur einen Fingerabdruck; beim Start prüft er neu und startet nur im noch fokussierten Workspace.
- Editor-Link: `universe.openEditor` zeigt das Editor-Panel per `plugins.open` (wie `orca plugin open`, Host-Recht des lokalen Runtime-Clients) und der Editor holt sich das Ziel per `editor.takeTarget` (einmalig) oder `editor.focusProfile`.
- Die Panel-Beschriftung (`Box` ab Orca 1.4.248) und die Prozentflächen sind mit Szenario-Daten per `orca plugin shot --scenario` bei 320 und 480 px aufgenommen (2026-12-02, Orca 1.4.287, Branch `evidence/81-82-plugin-shots`), nicht mit echten Profilen; Rückfall wäre eine Rollenliste mit Balken. Befehl, Voraussetzungen (Fenster minimiert, keine Plugin-Freigabe nötig) und die Altbild-Falle: [Plugin-README, Screenshots](fork-plugins/agent-profile-editor/README.md#screenshots). Jedes Bild ansehen, bevor es als Beleg dient.
- Beim Upstream-Sync zusätzlich prüfen: `plugins.list` und `plugins.open` (Parameter; `plugins.open` braucht `host-admin`), `createTerminal` mit `agentProfile` (und dass vorgegebene `tabId`/`leafId` mit `requireFreshPane` weiter einen neuen Pane mit genau diesem Schlüssel ergeben), die Viewer-Regel `focus-in-workspace` (`terminal-presentation-ipc-bridge.ts` aktiviert mit gesetztem `agentLaunchViewer` keinen Workspace, `agent-launch-tab-presentation.ts` wählt den Tab nur im gezeigten Workspace; Test `map-start-tab-viewer.test.ts`), Box-Props in `docs/reference/plugin-declarative-ui.md`, Frame-API `window.orca.plugin` und `--orca-*`-Variablen (`docs/reference/plugin-authoring.md`, `plugin-isolated-frames.md`). Von der Karte berührte Upstream-Datei: nur `rpc-params-catalog.generated.ts` (+4, neu erzeugen statt mergen).

## Upstream-Sync (stablyai/orca)

Remotes: `origin` = metda11/orca, `upstream` = stablyai/orca (einmalig:
`git remote add upstream https://github.com/stablyai/orca.git`). Ablauf: `/sync-upstream`.

- Per **Merge** synchronisieren (`git merge upstream/main`), nie rebasen und nie Force-Push auf `main`:
  mehrere Sessions und Worktrees bauen auf `main` auf.
- Nicht synchronisieren, solange Agents oder Workflows PRs nach `main` mergen.
- Eigene Änderungen in neuen Dateien/Verzeichnissen halten (z. B. `src/shared/agent-profile/`), Änderungen
  an Upstream-Dateien klein halten. Konflikt im Merge lösen und committen, beide Seiten erhalten.
- Offene Feature-Branches danach mit `git merge main` nachziehen.
- `src/renderer/src/i18n/en-runtime-required.json` (Upstream-Datei, generiert) = Upstream-Stand plus die Pluralschlüssel
  des Forks (`agentProfile.*`, `automations.agentProfile.*`, `stats.profileLoadout.*`). Nach dem Merge und bei neuen
  Fork-Schlüsseln `pnpm run sync:localization-runtime-catalog`, dann den Diff ansehen: nur Fork-Schlüssel und vom Merge
  geänderte Einträge, sonst nicht committen. Überzählige Einträge meldet `verify:localization-runtime-catalog` nur als
  Hinweis („no longer required“); steht dort eine Zahl, Herkunft klären (#121: 527 kamen mit #52 aus dem Fork, Upstream
  hatte keine). Hat Upstream selbst Überhang, ihn stehen lassen und Fork-Schlüssel von Hand ergänzen.
- Vor jedem Sync ein Backup-Branch `backup/pre-sync-<datum>` nach `origin` pushen (macht `/sync-upstream`).
- Alternativ GitHub „Sync fork“ → „Update branch“, danach lokal `git pull`. **Nie „Discard commits“ wählen**: das wirft unsere Commits weg.
