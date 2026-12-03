# Live-Nachweis #116: Automation-Läufe mit Profil

- Umgebung: Dev-Build `main` 9f76ba5039 (enthält PR #145 und #127), Windows, eigenes Dev-Profil
- Datum: 2026-12-03
- Testdaten: Automations `zz-live-auto-existing` (bestehender Workspace livetest/main) und
  `zz-live-auto-perrun` (neuer Workspace je Lauf, Projekt livetest), Agent Claude, Profil `zz-livetest`,
  Prompt "Antworte nur mit OK", je einmal "Jetzt ausführen". Danach entfernt (Automations samt
  Laufhistorie, per-run-Worktree samt Branch).

| Datei | Fall |
| --- | --- |
| `evidence/issue-116/116-1-editor-existing-profile.png` | Editor der Automation "bestehender Workspace", Feld Agent-Profil = zz-livetest |
| `evidence/issue-116/116-2-editor-perrun-profile.png` | Editor der Automation "Neue Ausführung" (new_per_run), Feld Agent-Profil = zz-livetest |
| `evidence/issue-116/116-3-existing-run-done.png` | Lauf #1 (bestehender Workspace): Erledigt, Ausgabe OK |
| `evidence/issue-116/116-4-existing-run-chip.png` | Lauf-Terminal in livetest/main mit Profil-Chip zz-livetest (geschwärzt: Pfadzeile) |
| `evidence/issue-116/116-5-perrun-run-chip.png` | Lauf-Terminal im neuen Workspace auto-zz-live-auto-perrun-run-1 mit Profil-Chip zz-livetest (geschwärzt: Pfadzeile) |

Die Pfadzeile im Claude-Kopf ist geschwärzt, sonst sind die Bilder unverändert (nur zugeschnitten).
