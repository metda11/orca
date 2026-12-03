# Beleg #107: Profil-Editor, MCP-Server-Zeilen bei 320 px

- Umgebung: Dev-Build von metda11/orca, `main` 9f76ba5039 (enthält den Fix aus PR #108), Windows, Dev-Fenster minimiert.
- Datum: 2026-12-03
- Befehl: `orca plugin shot fork-plugins/agent-profile-editor --panel editor --scenario measured --width <320|480> --theme <light|dark> --out ...`
- Daten: synthetisch aus dem Szenario `measured` (`src/panel.check.ts`), nichts geschwärzt.

| Fall | Ergebnis | Bild |
|---|---|---|
| 320 px hell: "Back to Claude default" in eigener Zeile, org:wiki mit Notiz unter dem Schalter, kein horizontaler Scrollbalken | ok | `107-editor-320-light.png`, Ausschnitt `107-editor-320-light-unten-2x.png` |
| 320 px dunkel: wie hell | ok | `107-editor-320-dark.png`, Ausschnitt `107-editor-320-dark-unten-2x.png` |
| 480 px hell: org:wiki und repo mit Schalter rechts, Notiz darunter | ok | `107-editor-480-light.png` |
| 480 px dunkel: wie hell | ok | `107-editor-480-dark.png` |
| Vergleich vorher (Branch `evidence/81-82-plugin-shots`, 320 px hell): Notiz über dem Schalter, horizontaler Scrollbalken | - | `82-vorher-320-light-unten-2x.png` |

Grenzen:

- Bei 320 px liegt die repo-Zeile unterhalb des Bildausschnitts (Panelhöhe 1189 px, `--height` wirkt beim Panel nicht, ein Szenario-Shot kann nicht scrollen). Bei 480 px ist sie zu sehen.
- Die `*-unten-2x.png` sind auf das Doppelte vergrößerte Ausschnitte (y 940 bis 1189) der jeweiligen Aufnahme.
- Viele Aufnahmen kamen als altes Fensterbild oder als Bild des vorigen Shots zurück (siehe Plugin-README, Abschnitt "Look at every image"). Verwendet sind nur Bilder, die das Panel in der verlangten Breite und im verlangten Theme zeigen; 320 dunkel und 480 dunkel kamen je zweimal byte-gleich.
