# Live-Nachweis #110 (2026-12-03)

Umgebung: Dev-Build `main` 9f76ba5039 (`pnpm dev`, eigenes Profil `orca-dev`), Windows, Workspace `livetest/main`
(leeres Git-Repo, Projekt mit Worktree-Identität `wt2:local:…`). Geladenes Plugin `local.agent-profile-editor`:
installierte Kopie vom 2026-12-02 (contentHash `8bd038fc…`), nicht das `dist/` von 9f76ba5039.
Bedient per `orca computer` im Hintergrund. In allen Bildern ist die Terminalzeile mit dem Benutzerpfad geschwärzt.

| Fall | Ergebnis | Bild |
|---|---|---|
| Universum: Karte `zz-livetest`, Start offen, keine Vorab-Befunde | gesehen | `110-a1-universe-card-zz-livetest.png` |
| Universum: „In main starten“ | abgelehnt: „Open a workspace to start a profile in it.“, kein Tab, kein runs.json-Eintrag | `110-a2-universe-start-refused-no-workspace.png` |
| Universum: zweiter Versuch nach Worker-Idle-Reap | abgelehnt: „Another workspace is focused now…“ | `110-a3-universe-start-after-worker-idle.png` |
| Sonnensystem: Planet `Plan only`, Karte | gesehen | `110-b1-solar-card-plan-only.png` |
| Sonnensystem: „In main starten“ | abgelehnt wie im Universum | `110-b2-solar-start-refused-no-workspace.png` |

Nicht geprüft, weil kein Start zustande kam: Profil-Chip, aktiver Tab, `paneKey` in runs.json.

## Wiederholung nach #155 und #156 (2026-12-03, 18:20–18:37)

Umgebung: Dev-Build `main` 9b69e46075 (`pnpm dev`, Profil `orca-dev`), Windows, Workspace `livetest/main`
(Worktree-Identität `wt2:local:…`). Geladenes Plugin `local.agent-profile-editor` mit contentHash `87def9dc…`
(gleich dem Ordner im Haupt-Checkout, `build.mjs --check` grün), Rechte `workspace:read` und `storage:own`.
Bedient per `orca computer`. Die Bilder zeigen keinen Benutzerpfad (Claude-Kopf mit `~`); in `retest-d1`
ist der Terminalbereich geschwärzt.

| Fall | Ergebnis | Bild |
|---|---|---|
| Universum: Karte `zz-livetest`, keine Vorab-Befunde, Start offen | gesehen | `retest-a1-universe-card-zz-livetest.png` |
| Universum: „In main starten“ (18:21) | gestartet: neuer Tab `zz-livetest` aktiv, Profil-Chip `zz-livetest`, Claude in plan mode, Karte „Gestartet…“ | `retest-a2-universe-started-tab-chip.png` |
| Sonnensystem: Planet `Plan only`, Steckbrief | gesehen | `retest-b1-solar-card-plan-only.png` |
| Sonnensystem: „In main starten“ (18:25) | gestartet: neuer Tab `Plan only` aktiv, Profil-Chip `Plan only`, plan mode | `retest-b2-solar-started-tab-chip.png` |
| Universum: Karte offen, Worker abgeräumt (`worker reaped after idle period` 18:33:54), dann Start (18:34) | gestartet im selben Workspace, keine Meldung „anderer Arbeitsbereich“ | `retest-c1-universe-start-after-worker-reap.png` |
| Gegenprobe: anderen Workspace fokussiert | Universum schließt die Karte und zeichnet die Übersicht neu; ein Start aus der alten Karte ist so nicht erreichbar, darum nicht geklickt (kein Start im anderen Workspace) | `retest-d1-other-workspace-card-closed.png` |

runs.json (je Start ein neuer Eintrag, `paneKey` = `tabId:leafId` des neuen Terminals laut `orca terminal list`):

| Start | Profil | paneKey stimmt | sessionId gebunden |
|---|---|---|---|
| 18:21:25 Universum | `zz-livetest` | ja | ja |
| 18:25:35 Sonnensystem | `orca-plan` (Plan only) | ja | ja |
| 18:34:38 Universum nach Worker-Leerlauf | `zz-livetest` | ja | nein (Claude nach etwa 40 s ohne Prompt beendet; Ursache nicht untersucht) |

Startargumente (Prozess-Kommandozeile bzw. `orca terminal read --screen`, Benutzer ersetzt):
- `zz-livetest`: `claude --plugin-dir <userData>\claude-agent-view\…\orca-agent-view --settings <userData>\agent-profiles\zz-livetest\settings.json --permission-mode plan`
- `Plan only`: `claude --plugin-dir <userData>\claude-agent-view\…\orca-agent-view --permission-mode plan`

Nach dem Worker-Neustart schrieb das Plugin keinen neuen Fingerabdruck-Schlüssel (`plugins-data/audit.log`:
einziges `storage.set key=workspaceFingerprintKey` um 18:13:33, vor dem Test).
Preflight-Vorschau: kein Befund und kein Hinweis „konnte nicht vorab geprüft werden“. Ob die Vorschau
„geprüft ohne Befund“ oder „übersprungen“ meldete, zeigt die UI nicht; sie nutzt dieselbe Workspace-Auflösung wie der Start.
Jeder gestartete Claude wurde mit `/exit` beendet und sein Tab geschlossen.
