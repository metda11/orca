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

## Wiederholung 2026-12-03 abends (nach #155 und #156)

- Umgebung: Dev-Build `main` 9b69e46075 (`pnpm dev`, Profil `orca-dev`, Windows), Workspace `livetest/main`.
- Plugin `local.agent-profile-editor`: contentHash `87def9dc…` aus dem Haupt-Checkout auf `main` (`build.mjs --check` ohne Befund), Rechte `workspace:read` und `storage:own`. Die Texte des Panels sind jetzt deutsch (#117).
- Panel-Aufnahmen: `orca plugin shot local.agent-profile-editor --panel solar --width <320|480> --theme <light|dark>` bei minimiertem Fenster (über dessen Minimieren-Knopf). Jeder Aufruf: `themeApplied: true`, `settled: true`, `errors: []`. Zwei Wiederholungen (320 hell, 480 dunkel, jeweils nach einer anderen Aufnahme) lieferten dieselben Bytes; kein Altbild (#157).
- Die Aufnahmen sind 431 px hoch (vormittags 1089 px). Das Panel scrollt darin (Scrollbalken rechts); bei 480 px reicht der Ring über den sichtbaren Ausschnitt hinaus. `--height` gilt nur für Editor-Aufnahmen. Die ganze Höhe zeigen die Bilder vom Vormittag.
- Start-Bilder: Fensteraufnahmen per `orca computer` um 18:25 (dieselben Bilder wie `retest-b1`/`retest-b2` in `evidence/110-live-20261203`).
- Geschwärzt: die Planetenbeschriftung der Rolle außerhalb von „Orca“.

| Bild | Fall | Ergebnis |
| --- | --- | --- |
| `retest-solar-320-light.png` | 320 px, hell | Ring passt in die Breite, deutsche Texte |
| `retest-solar-320-dark.png` | 320 px, dunkel | dunkler Hintergrund: `--orca-*` greift |
| `retest-solar-480-light.png` | 480 px, hell | Ring passt in die Breite |
| `retest-solar-480-dark.png` | 480 px, dunkel | wie 320 dunkel |
| `retest-start-1-solar-card-plan-only.png` | Planet „Plan only“ gewählt, Steckbrief mit „In main starten“ | Steckbrief vollständig |
| `retest-start-2-solar-started-tab-chip.png` | „In main starten“ | gestartet: neuer Tab „Plan only“ aktiv, Profil-Chip, plan mode, Meldung „Gestartet. Das Claude-Terminal ist im Arbeitsbereich geöffnet.“ |
