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
