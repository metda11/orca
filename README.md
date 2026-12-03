# Live-Nachweis #92 (Sonnensystem-Panel im laufenden Orca)

- Datum: 2026-12-03
- Umgebung: Dev-Build von metda11/orca, `main` 9f76ba5039 (`pnpm dev`, Profil `orca-dev`, Windows), Workspace `livetest/main`.
- Plugin `local.agent-profile-editor`: installierte Kopie vom 2026-12-02 (contentHash `8bd038fc…`), nicht das `dist/` von 9f76ba5039. Darum sind die eigenen Texte des Panels noch teils englisch.
- Panel-Aufnahmen: `orca plugin shot local.agent-profile-editor --panel solar --width <320|480> --theme <light|dark>` bei minimiertem Fenster. Jeder Aufruf meldete `themeApplied: true`, `settled: true`, `errors: []`. Zwei Wiederholungen (320 hell, 480 dunkel) lieferten dieselben Bytes.
- Start-Bilder: Fensteraufnahmen per `orca computer` aus dem Lauf 11:37–11:51 (dieselben Aufnahmen wie in `evidence/110-live-20261203`).
- Geschwärzt: Rolle und Profil außerhalb von „Orca“ (Planetenbeschriftung und Listenzeile), in den Fensterbildern zusätzlich die übrigen Projekte und die Terminalzeile mit Benutzerpfad.

| Bild | Fall | Ergebnis |
| --- | --- | --- |
| `92-solar-320-light.png` | 320 px, hell | Panel vollständig, Ring passt in die Breite |
| `92-solar-320-dark.png` | 320 px, dunkel | Hintergrund `#0a0a0a` statt Rückfall `#ffffff`: `--orca-*` greift |
| `92-solar-480-light.png` | 480 px, hell | Panel vollständig |
| `92-solar-480-dark.png` | 480 px, dunkel | wie 320 dunkel |
| `92-start-1-solar-card-plan-only.png` | Planet „Plan only“ gewählt, Steckbrief mit „In main starten“ | Steckbrief vollständig |
| `92-start-2-solar-start-refused.png` | „In main starten“ | abgelehnt: „Open a workspace to start a profile in it.“ (`no_workspace`), kein Tab, kein Lauf; Ursache in #155 |
