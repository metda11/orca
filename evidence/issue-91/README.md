# Live-Nachweis #91 (2026-12-03)

Umgebung: Dev-Build von metda11/orca, `main` 9f76ba5039 (`pnpm dev`, Profil `orca-dev`), Plugin
`local.agent-profile-editor` freigegeben, Fenster minimiert. Aufnahmen mit `orca plugin shot`
(Live-Panel `universe` mit `--act`, Szenario `central-warnings`).

Ergebnis: Die Aufnahmen liefern im minimierten Dev-Fenster alte Fensterbilder. Kein Bild zeigt die
Karte mit Preflight-Befund. Die Bilder hier belegen den Aufnahmefehler, nicht die Funktion.

| Datei | Aufruf | Was das Bild zeigt |
|---|---|---|
| `91-c-scenario-320-altbild.png` | `--scenario central-warnings --width 320` | linke Orca-Seitenleiste statt Panel (geschwärzt: Projektliste) |
| `91-c-scenario-480-vorbild.png` | `--scenario central-warnings --width 480` | die 320-px-Vorschau des vorigen Aufrufs, rechts das Fenster dahinter (geschwärzt: Terminal) |
| `91-a-live-act-320-ohne-karte.png` | Live, `--width 320 --act activateRow zz-livetest` | Karte ohne Steckbrief, obwohl der Act `ok` meldet (geschwärzt: ein fremdes Profil) |

Alle drei Aufrufe meldeten `ok`, `settled: true`, `errors: []`.
