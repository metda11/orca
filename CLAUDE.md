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

Der Picker (`src/renderer/src/components/agent-profile/`) hängt nur an zwei Upstream-Stellen: `use-tab-agent-menu-launch.ts` (Wrapper `useProfileStartChoice` und `...pickedProfileLaunchArgs()` in den Launch-Args) und `main.tsx` (Host). Er trägt die Profil-ID über einen synchronen Scope (`profile-start-scope.ts`) in den Start: im Upstream-Sync prüfen, dass `runLaunch` die Args weiter synchron baut, sonst startet Claude ohne Profil (der Scope warnt dann per Toast). Die Texte stehen nur in `en.json` (kein `de.json`), Details im CHANGELOG.

## Profil-Editor (Orca-Plugin)

Der Editor ist ein Plugin-Panel in `fork-plugins/agent-profile-editor/` (Laden, Installieren, Neu-Bauen, Grenzen: dessen [README](fork-plugins/agent-profile-editor/README.md)). Die Regeln (Bearbeitbarkeit, Kopie, Entwurf, Schalterzeilen, Balken, Tipp) sind reine Funktionen in `src/shared/agent-profile/editor/`; Panel und Worker bündeln sie per esbuild. Main kennt nur zwei RPC-Methoden: `claudePlugins.profileEditorCatalog` und `claudePlugins.profileEditorSave` (Fork-Datei `agent-profile-editor-methods.ts`, Spread in `CLAUDE_PLUGIN_METHODS`). MCP-Configs verlassen Main nie (das Panel sieht nur Namen, es persistiert Entwürfe im Plugin-Speicher).

- Nach jeder Änderung an `fork-plugins/agent-profile-editor/src/` oder `src/shared/agent-profile/editor/` das Bundle neu bauen und `dist/` mitcommitten (`check.ps1` prüft per `build.mjs --check`). Texte nur Englisch in `src/messages.ts`.
- Der Worker erreicht Main über `<userData>/orca-runtime.json` und den NDJSON-Socket (`src/runtime-rpc.ts`, eigener Minimalclient; der CLI-Client zieht zod und Maschinenpfade ins Bundle). Das ist keine dokumentierte Plugin-API. Der Auth-Token bleibt im Worker: nie loggen, speichern oder ans Panel geben.
- Beim Upstream-Sync prüfen: Format von `orca-runtime.json`, NDJSON-Umschlag und Admission (`src/cli/runtime/connection/transport.ts`), die Lazy-Gruppe `claudePlugins.`, das Routing von `usage.call` mit `claudeUsage:getProfileLoadout`, Mindestversion und Komponenten des Plugin-UI (`docs/reference/plugin-declarative-ui.md`). `rpc-params-catalog.generated.ts` bei Konflikt neu erzeugen (`pnpm run generate:rpc-params-catalog`), nicht von Hand mergen.
- Upstream-Dateien, die der Editor anfasst: `src/shared/rpc-contract/rpc-params-catalog.generated.ts` (+6, generiert), `src/renderer/src/i18n/locales/en.json` (+2, Keys `agentProfile.startPicker.editProfiles` und `.editorMissing`), `.oxfmtrc.json` (+1, `fork-plugins/*/dist/**` wie bei `examples/plugins`). Fork-Dateien, die sich ändern: `claude-plugin-inventory.ts` (+2), `AgentProfileStartPicker.tsx`, `agent-profile-catalog-service.ts`, `check.ps1`.
- Der Entwurf beim Schließen des Panels bleibt im Plugin-Speicher (`persist: 'plugin'`); `draftBaseState` erkennt ein inzwischen geändertes oder gelöschtes Basisprofil.

## Upstream-Sync (stablyai/orca)

Remotes: `origin` = metda11/orca, `upstream` = stablyai/orca (einmalig:
`git remote add upstream https://github.com/stablyai/orca.git`). Ablauf: `/sync-upstream`.

- Per **Merge** synchronisieren (`git merge upstream/main`), nie rebasen und nie Force-Push auf `main`:
  mehrere Sessions und Worktrees bauen auf `main` auf.
- Nicht synchronisieren, solange Agents oder Workflows PRs nach `main` mergen.
- Eigene Änderungen in neuen Dateien/Verzeichnissen halten (z. B. `src/shared/agent-profile/`), Änderungen
  an Upstream-Dateien klein halten. Konflikt im Merge lösen und committen, beide Seiten erhalten.
- Offene Feature-Branches danach mit `git merge main` nachziehen.
- Vor jedem Sync ein Backup-Branch `backup/pre-sync-<datum>` nach `origin` pushen (macht `/sync-upstream`).
- Alternativ GitHub „Sync fork“ → „Update branch“, danach lokal `git pull`. **Nie „Discard commits“ wählen**: das wirft unsere Commits weg.
