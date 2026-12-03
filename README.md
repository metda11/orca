# Live-Nachweis #84 (2026-12-03)

Umgebung: Orca-Fork als Dev-Build (`pnpm dev`), main 9f76ba5039, eigenes Dev-Profil, Windows.
Claude Code v2.1.318, Testordner `livetest` (leeres Git-Repo). Pfade mit Benutzernamen sind geschwaerzt.

| Fall | Ergebnis | Bild |
| --- | --- | --- |
| Picker aus dem Tab-Menue, Profil "Plan only" (permissionMode plan) markiert | ok | `evidence/issue-84/84-1-picker-plan-only.png` |
| Claude laeuft: Statuszeile "plan mode on", Profil-Chip "Plan only" in der Pane-Kopfzeile | ok | `evidence/issue-84/84-2-plan-only-running.png` |
| Startzeile nach `/exit`: `claude --plugin-dir '...' '--permission-mode' 'plan'`, ohne `--dangerously-skip-permissions` | ok | `evidence/issue-84/84-3-start-line-plan-only.png` |

Zusaetzlich (ohne Bild): Prozess-Kommandozeile des gestarteten claude.exe (Win32_Process) und
`runs.json`-Eintrag mit `profileId: orca-plan` und `paneKey`. Details im Kommentar zu #84.
