# Live-Nachweis #61 (Smoke-Test Profil-Start nach Variante B)

- Umgebung: Dev-Build `pnpm dev` auf `main` 9f76ba5039, eigenes Dev-Profil, Windows, Claude Code v2.1.318
- Datum: 2026-12-03
- Testordner: Projekt `livetest`, Worktree `main` (leeres Git-Repo)
- Bedienung: `orca computer` im Hintergrund, Terminal-Eingaben per `orca terminal send`

| Bild | Fall |
| --- | --- |
| 61-1-menu-picker-plan-only-chip.png | Menü-Start (+ → Claude) mit "Plan only": Chip in der Pane-Kopfzeile |
| 61-2-floating-workspace-no-claude-button.png | Floating Workspace: kein Claude-Knopf (defaultTuiAgent nicht gesetzt), Schnellstart dort nicht prüfbar (geschwärzt) |
| 61-3-picker-zz-livetest.png | Picker mit zz-livetest markiert (geschwärzt) |
| 61-4-zz-livetest-running-chip.png | Claude läuft mit zz-livetest, Chip, Statuszeile "plan mode on" |
| 61-5-workspace-switch-back-same-claude.png | Nach Workspace-Wechsel und zurück: derselbe Claude, Chip steht |
| 61-6-after-exit-no-restart-button.png | Nach /exit: Chip bleibt, kein Neustart-/Resume-Knopf in der Pane (geschwärzt) |

Geschwärzt: Benutzerpfade in Terminalzeilen.
