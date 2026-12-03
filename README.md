# Live-Nachweis #113 (Sonnensystem: Steckbrief nach Tab-Wechsel)

- Datum: 2026-12-03
- Umgebung: Dev-Build `main` 9f76ba5039 (Windows, 4K), Dev-Profil `orca-dev`, Workspace `livetest/main`, helles Theme.
- Plugin `local.agent-profile-editor`: installierter Stand rev `8bd038fc` vom 02.12., also vor #117. Darum zeigt das Panel seine eigenen Texte noch englisch. Das Layout ist dasselbe: `solar-panel.html` (CSS) ist identisch mit `main`, und die Panel-Quellen unterscheiden sich nur bei den Texten.
- Breite der rechten Seitenleiste: gespeichert sind 469 px. 320 und 480 px gab es nur über `orca plugin shot --width` (die Breite gilt nur während der Aufnahme). Ziehen am Rand braucht unter Windows den Vordergrund und wurde nicht gemacht.
- Ergebnis: Der Überstand trat in keinem Versuch auf. Nichts geschwärzt, denn die Ausschnitte zeigen nur die Seitenleiste ohne Pfade und Namen.

| Bild | Fall |
| --- | --- |
| 113-01 | 469 px, Steckbrief offen (Aufnahme des echten Panels) |
| 113-02 / 113-03 | Steckbrief offen, echtes Panel auf 320 und 480 px umgestellt |
| 113-04 | 469 px, Steckbrief offen, Editor-Tab Terminal 1 → Terminal 2 → Terminal 1: Steckbrief bleibt und passt |
| 113-05 | Activity-Bar Editor → Sonnensystem → Planet sofort gewählt: das Frame lädt neu (Steckbrief zu), danach passt er |
| 113-06 | Seitenleiste zu und wieder auf: das Frame lädt neu |
| 113-07 | Resize bei verstecktem Sonnensystem (Universum auf 320 px), dann Sonnensystem und Planet |
| 113-08 | Wechsel ins Sonnensystem bei 320 px, zurück auf 469 px, dann Planet |
| 113-09 | Workspace-Wechsel sculpin → livetest mit offenem Steckbrief: er wird absichtlich zurückgesetzt |
| 113-10 | „Im Editor ansehen“ aus dem Steckbrief (Tab-Wechsel durch das Panel selbst) |
| 113-11 | je dreimal 320 und 480 px im Wechsel, Steckbrief offen |
| 113-12 | Seite Plugins (Seitenleiste ausgehängt) und zurück |
