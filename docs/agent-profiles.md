# Agent-Profile in Orca (Fork)

Ein **Agent-Profil** ist ein benanntes Loadout für einen Claude-Code-Start: welche Plugins und
MCP-Server geladen werden, welches Modell, welche Rechte. Statt bei jedem Start die Settings-Datei
anzupassen, wählst du beim Start ein Profil, siehst vorher, was es mitbringt und wie viel Kontext es
kostet, und Orca prüft vor dem Start, ob es auf diesem Rechner überhaupt laufen kann.

Diese Seite erklärt das Ganze aus Nutzersicht und zeigt, wie die Teile zusammenhängen. Details zu
jeder Änderung stehen im [CHANGELOG](../CHANGELOG.md), Laden und Bauen des Plugins im
[Plugin-README](../fork-plugins/agent-profile-editor/README.md), Fork-Regeln und Sync-Checkliste in
der [CLAUDE.md](../CLAUDE.md).

## Die Teile auf einen Blick

| Teil                 | Wo                                                                | Wofür                                                                        |
| -------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Profil**           | Setting `agentProfiles`, zentraler Ordner, mitgelieferte Vorlagen | Das Loadout selbst                                                           |
| **Start-Picker**     | Dialog beim Start von Claude im Terminal                          | Profil wählen, Steckbrief und Gewicht sehen, starten                         |
| **Profil-Editor**    | Plugin-Panel rechts (Plugin „Agent Profiles“)                     | Lokale Profile anlegen, kopieren, bearbeiten                                 |
| **Profil-Universum** | Zweites Panel desselben Plugins                                   | Flächenkarte: Rolle → Profil → Plugin, Fläche = Gewicht; Start aus der Karte |
| **Sonnensystem**     | Drittes Panel desselben Plugins                                   | Dieselben Daten als Grafik: Rollen, Profile als Planeten, Plugins als Monde  |
| **Automations**      | Automation-Editor, Feld „Agent profile“                           | Automatisierte Läufe mit Profil                                              |
| **Profil-Chip**      | Kopfzeile des Terminal-Panes                                      | Zeigt, mit welchem Profil der Agent läuft                                    |
| **Stats & Usage**    | Nutzungsstatistik                                                 | Soll (Profil) gegen Ist (tatsächlich genutzt) je Lauf                        |

```mermaid
flowchart LR
  subgraph Quellen
    L[Lokale Profile<br/>Setting agentProfiles]
    Z[Zentraler Ordner<br/>agentProfileCentralDir, nur lesen]
    D[Vorlagen<br/>orca-plan, orca-review]
  end
  K[Katalog<br/>Herkunft, schreibgeschützt, Zustand]
  L --> K
  Z --> K
  D -->|einmal kopiert| L
  K --> P[Start-Picker]
  K --> E[Editor-Panel]
  K --> U[Universum- und Sonnensystem-Panel]
  K --> A[Automation]
  E -->|speichert nur lokal| L
  P --> PF{Preflight}
  U --> PF
  A --> PF
  PF -->|ok| S[Claude-Start mit Profil-Argumenten<br/>Dateien unter userData/agent-profiles/id]
  PF -->|Fehler| X[Start abgelehnt mit Befunden]
  S --> R[runs.json → Profil-Chip, Stats & Usage]
```

## Was ein Profil enthält

Ein Profil ist JSON. Jedes weggelassene Feld heißt „Claude-Standard beibehalten“.

```json
{
  "id": "bc-review",
  "name": "BC Review",
  "group": "Review",
  "description": "Reviewt AL-Code ohne Dateien zu ändern.",
  "permissionsNote": "Edit und Write gesperrt; Shell-Befehle bleiben möglich.",
  "enabledPlugins": ["example-plugin@example-marketplace"],
  "mcpServers": { "docs": { "type": "http", "url": "https://example.invalid/mcp" } },
  "model": "sonnet",
  "permissionMode": "default",
  "disallowedTools": ["Edit", "Write", "NotebookEdit"]
}
```

| Feld                                                             | Wirkung beim Start                                                                                               |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `group`, `description`, `permissionsNote`                        | Nur Anzeige (Rolle, „Wofür“, Rechte-Hinweis). Erreichen nie die Startargumente.                                  |
| `enabledPlugins`                                                 | Diese Plugins sind an, **alle anderen installierten aus** (Ausnahme: org-synchronisierte Plugins, siehe unten).  |
| `pluginDirs`                                                     | Zusätzliche Plugin-Ordner (`--plugin-dir`).                                                                      |
| `mcpServers`                                                     | Strikter MCP-Scope: nur diese Server laden.                                                                      |
| `model`, `allowedTools`, `disallowedTools`, `appendSystemPrompt` | Werden zu den entsprechenden Claude-Flags. Ein im Menü explizit gewähltes Modell gewinnt trotzdem.               |
| `permissionMode`                                                 | Wird zu `--permission-mode` (auch `default`) und **ersetzt Orcas eigene Berechtigung**, siehe unten.             |
| `accountId`                                                      | Bindet an ein Claude-Konto. Solche Profile werden im Picker angezeigt, aber nicht gestartet, und nie bearbeitet. |

**Rechte:** Nennt ein Profil `permissionMode`, hängt Orca für diesen Start keine eigene Berechtigung an:
weder `--dangerously-skip-permissions` noch das `--permission-mode` aus den Settings (für alle Agents,
nur für Claude oder für diesen Start gewählt). Claude bekommt nur den Modus des Profils, auf jedem Startweg
(Picker, auch mit im Picker-Panel bearbeiteten Argumenten, Schnellstart, Karte, Sonnensystem, Automation).
Eigene Argumente aus den Agent-Settings oder dem Picker-Panel bleiben hinter dem Profil stehen; ein
Rechte-Flag, das dort selbst eingetragen ist, gewinnt also. Profile ohne `permissionMode` und „No profile“
starten mit Orcas Berechtigung wie bisher. Steckbrief im Picker und Karte im Universum zeigen sie darum als
„Orca-Einstellung“ (englisch „Orca’s setting“), ein ausdrücklich gesetztes `default` als `default`.

Die Profil-Dateien (`--settings`, `--mcp-config`) schreibt Orca direkt vor dem Start nach
`<userData>/agent-profiles/<id>/`.

Org-synchronisierte Plugins (`<name>@synced`) schaltet ein Profil mit Plugin-Liste wie jedes andere
(#177): Genannte stehen in seiner `settings.json` auf `true`, nicht genannte auf `false`, und Claude
lädt sie dann nicht. Das gilt auch, wenn Claudes eigene Einstellungen ein solches Plugin an- oder
abschalten. Ohne Plugin-Liste schreibt das Profil nichts, dann entscheiden Claudes Einstellungen wie ohne
Profil. Editor (Schalter wie bei jedem Plugin, Badge „Organisation“, „Organisation – in Claudes
Einstellungen aus“, wenn Claude es abschaltet), Gesamtbalken, Picker-Gewicht, Universum, Sonnensystem
und Preflight folgen derselben Regel. Bis #177 schrieb ein Profil sie nie auf `false` (#109); Läufe aus
dieser Zeit führen sie in Stats & Usage noch als „von der Organisation“.

Ausnahme **Pflicht-Plugins** (#179): Führt das Org-Manifest
(`~/.claude/plugins/synced/<konto>/manifest.json`) ein Plugin mit `installationPreference: 'required'`
(z. B. `inno-core`), lädt Claude es in jedem Profil, auch wenn dessen `settings.json` es auf `false`
setzt (gemessen mit Claude Code 2.1.332; `/plugin` zeigt „required by your organization“). Orca zählt es
darum in jedem Profil als geladen: im Gewicht, in Karte, Universum und Sonnensystem, im Preflight und
im Soll eines Laufs (Stats & Usage, „von der Organisation“).
Im Editor ist sein Schalter an und gesperrt, Badge „Organisation – Pflicht, lädt immer“. Plugins mit
`available` bleiben schaltbar.

### Drei Herkünfte

- **Lokal**: in deinen Orca-Settings. Nur diese bearbeitet der Editor.
- **Zentral**: ein Ordner mit `*.json`-Profilen (Setting `agentProfileCentralDir`), z. B. vom Team
  geteilt. Orca liest ihn nur. Ein zentrales Profil gewinnt gegen ein lokales mit gleicher ID. Orca
  warnt, wenn andere in den Ordner schreiben dürfen, und überspringt ungültige oder doppelte Dateien.
- **Vorlage** (`orca-plan`: nur planen; `orca-review`: Review ohne Edit-Tools): wird einmal in die
  lokalen Profile kopiert. Ändert sich die Vorlage, gilt eine unveränderte Kopie als `outdated`, eine
  von Hand geänderte als `edited`. Im Editor setzt **Reset to template** sie zurück; eine geänderte
  Kopie bleibt vorher als `<id>-edited` erhalten.
- **Seed-Ordner** (#184): Jede gültige `*.json` in `<userData>/agent-profile-seeds/` (Dev: `%APPDATA%\orca-dev\agent-profile-seeds`) ist eine weitere Vorlage und wird wie die eingebauten behandelt: einmal als bearbeitbare lokale Kopie angelegt, danach `Reset to template`, `outdated` und `edited`. Gleiche Prüfung wie beim Zentralordner (höchstens 50 Dateien, ungültige werden übersprungen). Eine eingebaute ID gewinnt gegen eine Seed-Datei. So bleiben Plugin-Namen einer Organisation aus dem Repo. Orca ohne diesen Ordner kennt nur die eingebauten Vorlagen; wer eine Seed-Datei ändert, sieht die Kopie als `outdated`.

## Gewicht: was ein Profil an Kontext kostet

Jedes Plugin lädt ständig Text in den Kontext (Skill- und Agent-Beschreibungen, Befehle). Orca misst
das im Hintergrund mit `claude plugin details` und zeigt es als **gemessen**. Für MCP-Server gibt die
CLI keine Zahl her, daher **geschätzt** pauschal 3.000 Tokens je Server, immer getrennt ausgewiesen.

- Die Anzeige wartet nie auf die Messung: Noch nicht gemessene Plugins stehen als „wird gemessen“
  (`…`), die Oberfläche fragt alle 3 s nach, solange etwas aussteht.
- Zahlen stehen im Format von Orcas UI-Sprache (Deutsch `24.637`, Englisch `24,637`), im Picker
  genauso wie in Editor, Karte und Sonnensystem.
- Gilt für das Konto des Rechners. Bei SSH-, WSL- oder Paired-Workspaces werden nur die Plugins des
  Kontos gewogen; die Oberfläche sagt das dazu.
- Gezählte MCP-Server ohne strikten MCP-Scope: die der geladenen Plugins, die der `.mcp.json` des
  Arbeitsbereichs und die eigenen Server des Kontos aus `~/.claude.json` (Benutzerebene `mcpServers`,
  lokale Ebene unter `projects.<Ordner>.mcpServers`; #179). Im Editor steht so ein Server als nicht
  schaltbare Zeile „eigener Server (.claude.json), mit striktem Scope aus“. Mit striktem Scope zählen
  nur die Server des Profils: Claude lädt dann keinen anderen, auch keinen aus Plugins (gemessen
  2026-12-09 mit Claude Code 2.1.332).
- **Nicht gezählt** werden die Connectoren des claude.ai-Kontos (z. B. „claude.ai Gmail“): Ihre Liste
  kommt beim Start vom Server, lokal gibt es keine verlässliche Kopie davon. Ob ein strikter MCP-Scope
  sie abschaltet, ist nicht geprüft.

## Preflight: Prüfung vor jedem Start

Vor jedem Profil-Start (Picker, Karte, Sonnensystem, Automation) prüft Orcas Hauptprozess das Profil gegen diesen
Rechner, ohne Netzwerk:

- Plugin installiert und Ordner vorhanden, `--plugin-dir` existiert
- MCP-Server-Definition gültig, Startskript vorhanden, Credential-Variablen gesetzt (nur Name, Warnung)
- Tool-Namen nur für Server im strikten Scope
- Firmenrichtlinie `disableSideloadFlags` (Orcas eigene Prüfung: managed-settings samt `managed-settings.d`,
  `remote-settings.json` des Claude-Konfigordners, unter Windows Registry HKLM und HKCU, unter macOS das Profil)

**Fehler sperren den Start** und werden angezeigt, Warnungen werden nur gelistet. Picker, Karte und
Sonnensystem zeigen die Befunde in Orcas UI-Sprache; im Lauf-Protokoll einer Automation und in der
Fehlermeldung beim Start bleiben sie englisch. Kein Startweg
startet Claude stillschweigend ohne Profil: Was nicht geht, wird mit Grund abgelehnt.

Auch der Grund einer Ablehnung ohne Befund (anderer Agent, Remote-Host, ungültige oder unbekannte ID,
Konto-Profil, Chat, wartender Prompt) steht im Picker, in der Meldung beim Terminal-Start, auf der Karte
und im Sonnensystem in Orcas UI-Sprache. Scheitert der Start selbst, nennt die Karte Orcas Fehlertext
dahinter unübersetzt. Automations behalten ihre englischen Gründe im Lauf-Protokoll und beim Speichern.

Abgelehnt werden immer: andere Agents als Claude, Chats, Remote-/WSL-/Web-Hosts, Prompts, die auf
den Agent warten, Profile mit `accountId`, unbekannte IDs. WSL heißt auch: ein Workspace mit
Windows-Pfad, dessen Terminal in WSL läuft (Windows-Shell `wsl.exe` in den Einstellungen,
Shell-Override `wsl.exe` oder Projekt-Runtime WSL). Claude in WSL liest die Profildateien unter dem
Windows-Pfad von Orcas userData nicht. Der Picker sieht dort nur den Pfad und erscheint; Main lehnt
den Start beim Öffnen des Terminals ab, bevor Profildateien geschrieben werden (#122). Braucht die
Projekt-Runtime eine Reparatur, scheitert der Start mit derselben Meldung wie ohne Profil, ebenfalls
bevor Profildateien oder ein Lauf geschrieben werden (kein Profil-Chip ohne laufendes Claude).

## Start-Picker

Startest du Claude im Terminal über das „+“-Menü der Tab-Leiste, die Zeilen im New-Tab-Menü oder
das Split-Pane-Landing, kommt zuerst der Picker. Auch die **Schnellstarts** fragen: das Tastenkürzel
für einen neuen Agent-Tab (auch im schwebenden Workspace und auf dem Split-Pane-Landing) und der
Agent-Knopf des schwebenden Terminals, sofern Claude dort als Terminal startet und nicht als Chat.

- **Links** eine schmale Liste: „Kein Profil“ (vorausgewählt), dann die Profile nach Rolle, je mit
  Gewicht.
- **Rechts** der Steckbrief: Wofür, was es mitbringt, was es ausschaltet, Gewicht (gemessen und
  geschätzt), Rechte (erst die Fakten, dann „Profil sagt“), nicht installierte Plugins.
- **Darunter** die Preflight-Befunde des gewählten Profils. Fehler sperren **Starten**.
- **Enter** startet sofort mit „Kein Profil“, also wie früher.
- **Edit profiles** öffnet das Editor-Panel mit dem im Picker markierten Profil (wenn das Plugin
  geladen ist; ungespeicherte Änderungen im Editor werden vorher abgefragt).
- Die Checkbox **Auch bei Tastenkürzel und schwebendem Knopf fragen** schaltet die Schnellstarts
  zurück auf Direktstart ohne Profil. Die Wahl gilt je Rechner; die Menü-Starts fragen immer, dort
  lässt sie sich wieder einschalten.

Kein Picker erscheint bei Chats, anderen Agents, Remote/WSL-Pfad/Web und Workspaces, die nicht auf
diesem Rechner liegen (eine WSL-Shell auf einem Windows-Pfad: siehe oben). Nach dem Start zeigt die Pane-Kopfzeile den **Profil-Chip**. Ein Pane mit Chip
hält die Kopfzeile frei (wie bei Pane-Titel und Bild-Chips): das Terminal beginnt eine Zeile tiefer,
der Chip verdeckt keine Ausgabe, auch wenn die Tab-Gruppe nicht fokussiert ist.

## Das Plugin „Agent Profiles“

Editor, Universum und Sonnensystem sind **ein** Orca-Plugin mit drei Panels in der rechten
Activity-Bar (Symbole für Universum „layers“, Sonnensystem „globe“), Quelle in
[`fork-plugins/agent-profile-editor/`](../fork-plugins/agent-profile-editor/). Es braucht Orca
1.4.248 oder neuer, die Desktop-App und diesen Fork (die Runtime-Methoden sind Fork-Code).

### Einrichten

1. Settings → Plugins → Plugins einschalten.
2. Installieren: `orca plugin install ./fork-plugins/agent-profile-editor` (Schlüssel
   `local.agent-profile-editor`), danach freigeben. Der Worker läuft mit den Rechten deines Kontos und
   spricht Orcas lokale Runtime an wie die `orca`-CLI. Nach einem Update erneut installieren; bringt
   das Update ein neues Recht mit (seit #156 `storage:own`), fragt Orca einmal neu nach der Freigabe.
3. Entwicklung: Settings → Plugins → Development folders, oder
   `orca plugin dev load fork-plugins/agent-profile-editor --approve <fingerprint>`, und zwar aus dem
   Haupt-Checkout auf `main`, nicht aus einem Worktree.

### Wie es intern verbunden ist

```mermaid
flowchart LR
  subgraph Plugin
    UI1[Panel Editor]
    UI2[Panel Universum]
    UI3[Panel Sonnensystem]
    W[Worker]
  end
  UI1 <-->|Nachrichten| W
  UI2 <-->|Nachrichten| W
  UI3 <-->|Nachrichten| W
  W -->|orca-runtime.json + NDJSON-Socket| M[Orca Main]
  M --> C[claudePlugins.profileEditorCatalog]
  M --> SV[claudePlugins.profileEditorSave]
  M --> MC[claudePlugins.profileEditorMcpCopies]
  M --> RS[claudePlugins.profileEditorResetDefault]
  M --> ST[claudePlugins.profileStart]
  M --> PP[claudePlugins.profilePreflight]
  M --> TT[claudePlugins.profileEditorTakeTarget]
  M --> WT[claudePlugins.weights]
```

- Die Panels sehen von MCP-Configs nur die **Namen**; Configs mit Tokens verlassen den Hauptprozess
  nie. Beim Übernehmen eines Arbeitsbereichs- oder Plugin-Servers schickt das Panel nur Name und Quelle,
  Main liest und kopiert die Config. Der Auth-Token der Runtime bleibt im Worker.
- Der Worker gibt dem Panel nie die rohe Workspace-ID, nur einen Fingerabdruck. Beim Start prüft der
  Worker neu und startet nur im noch fokussierten Workspace. Der Fingerabdruck ist ein HMAC der ID mit
  einem zufälligen Schlüssel, den der Worker im eigenen Plugin-Speicher ablegt (Recht `storage:own`); auch
  den Schlüssel schickt der Worker nie ans Panel. Orca beendet den Worker nach fünf Minuten Leerlauf; der
  nächste liest denselben Schlüssel, so startet eine offen gelassene Karte weiter im selben Workspace
  (#156). Für den Schlüssel ist das eine Regel dieses Plugins, keine Grenze, die Orca durchsetzt:
  `storage:own` gilt für alle Oberflächen eines Plugins, ein Panel könnte ihn selbst lesen (eine
  Workspace-ID mit Pfad hält Orca dagegen selbst von Panels fern). Darum ruft kein Panel `storage.*` auf
  (der Entwurf liegt im Panel-Zustand, einer eigenen Datei); der Test `test/panel-storage.test.ts` des
  Plugins prüft das.
- Ein Entwurf bleibt beim Schließen des Panels im Plugin-Speicher erhalten.
- Sprung aus dem Picker: Orca merkt sich das markierte Profil eine Minute lang und gibt es dem Editor
  einmal (`profileEditorTakeTarget`); ein schon offener Editor wird direkt angestoßen.

### Profil-Editor

- **Anlegen, kopieren, bearbeiten** lokaler Profile. Zentrale und Vorlagen-Profile sind
  schreibgeschützt: Der Editor bietet eine Kopie an. Profile mit Claude-Konto werden nie geändert
  (eine Kopie verliert die Bindung).
- Bearbeitbar sind Name, Rolle, Beschreibung, Rechte-Hinweis, Plugin-Liste und MCP-Scope. Modell,
  Rechte, Tools und System-Prompt bleiben, wie sie sind.
- **MCP-Server**: Mit „Nur Profil-Server laden“ ist jeder Server einzeln schaltbar: die eigenen des
  Profils, die des Arbeitsbereichs (`.mcp.json` des fokussierten Arbeitsbereichs) und die aller
  installierten Plugins. Beim Speichern kopiert Orca die Config eines Arbeitsbereichs- oder
  Plugin-Servers ins Profil (Schnappschuss). Ein Plugin-Server heißt im Profil
  `plugin_<plugin>_<server>`, damit seine Tools dieselben Namen tragen wie beim Laden über das Plugin;
  `${CLAUDE_PLUGIN_ROOT}` wird durch den Plugin-Ordner ersetzt. **Server hinzufügen** legt einen neuen
  an (stdio: Befehl und Argumente; HTTP/SSE: URL). Werte für Umgebung und Header sind nur
  `${VARIABLE}`-Verweise (beim Header auch `Bearer ${VARIABLE}`), ebenso ein Token nach `--api-key`
  o. ä. in den Argumenten oder als Query-Parameter wie `api_key` in der URL; das prüft das Panel und
  noch einmal Main, und das Formular selbst wird nicht gespeichert.
- **Nur freigegebene Arbeitsbereichs-Server**: Ein Server aus der `.mcp.json` lässt sich nur kopieren,
  wenn du ihn in Claude für genau diesen Ordner freigegeben hast. Andere stehen gesperrt in der Liste
  („in Claude für diesen Ordner nicht freigegeben“); ein früher gewählter lässt sich nur noch
  ausschalten. Als Freigabe zählt `enabledMcpjsonServers` oder `enableAllProjectMcpServers: true` in
  deinen Claude-Einstellungen (`~/.claude/settings.json` bzw. `$CLAUDE_CONFIG_DIR/settings.json`), in den
  verwalteten Einstellungen (`managed-settings.json`, Kopie der Server-Einstellungen
  `remote-settings.json`) oder in der `.claude/settings.local.json` des Arbeitsbereichs, die Claudes
  Rückfrage schreibt; diese nur, solange git sie nicht versioniert (in keiner Schreibweise des Namens,
  auch nicht in einem `.claude`-Submodul) und `.claude` ein echter Ordner ist, kein Link. Die
  geteilte `.claude/settings.json` des Repositorys gibt nie frei, ein Repository kann sich also nicht
  selbst freigeben. `disabledMcpjsonServers` in irgendeiner dieser Dateien sperrt den Server, ebenso
  `enableAllProjectMcpServers: false` irgendwo die Freigabe für alle. Eine Freigabe in deinen eigenen
  oder den verwalteten Einstellungen gilt wie in Claude für jedes Repository; übernimm darum nur Server
  aus Repositorys, denen du vertraust (das Panel sagt es auch). Main prüft beim Speichern selbst
  und lehnt sonst mit `unapproved_mcp_server` ab (`agent-profile-mcp-approval.ts`, Regel in
  `claude-mcpjson-approval.ts`). Quelle der Schlüssel: code.claude.com/docs/en/settings-reference.
- **Veraltete Kopien**: Main vergleicht jeden eigenen Server des Profils mit dem Server, den der Editor
  im fokussierten Arbeitsbereich unter demselben Namen anbietet (Plugin-Server `plugin_<plugin>_<server>`,
  freigegebener Arbeitsbereichs-Server), und das Panel markiert eine abweichende Kopie als **Kopie
  veraltet** (`claudePlugins.profileEditorMcpCopies`, `agent-profile-mcp-copy-state.ts`; das Panel
  bekommt nur Namen, Quellen und die Namen der abweichenden Schlüssel wie `command` oder `env`, nie
  eine Config). Unter der Markierung steht, womit verglichen wurde
  („Per Name verglichen mit der .mcp.json von <Arbeitsbereich>“ bzw. „… mit dem Plugin <Plugin>“).
  Weicht bei einer Kopie aus der `.mcp.json` `command`, `args` oder `url` ab, ist die Markierung rot
  und darunter steht **Befehl in der .mcp.json geändert** (#151): Die Freigabe in Claude gilt nur für
  den Namen, neu kopiert läuft der neue Befehl in jedem Arbeitsbereich, in dem das Profil startet. Bei
  Plugin-Kopien bleibt der Hinweis aus, ihr Befehl ändert sich mit jedem `~gN`-Ordner.
  **Neu kopieren** lässt das Speichern die aktuelle Config aus dieser Quelle übernehmen
  (`fields.mcpServerRecopy`), mit denselben Prüfungen wie ein neu gewählter Server, Freigabe
  eingeschlossen; **Alte Kopie behalten** nimmt das zurück. Nach dem Speichern verschwindet die
  Markierung der neu kopierten Server sofort, auch wenn das Nachladen danach scheitert.
- **Schalterliste**: Unter jedem Plugin- und MCP-Schalter steht das Gewicht, das er hinzufügt. Die
  **Gesamtleiste** oben wandert bei jedem Schalter sofort mit (ohne Anfrage an Orca).
- **Tipp**: „In den letzten N Läufen nie benutzt“ erscheint je Plugin, wenn mindestens 3 Läufe des
  Profils (oder des Profils, von dem es kopiert ist) vorliegen. Slash-Commands und Hooks hinterlassen
  keine Spur, daher ist das ein Hinweis, kein Beweis.
- Gespeichert wird immer nur das eine lokale Profil. Wurde es inzwischen anderswo geändert oder
  gelöscht, merkt der Editor das (`draftBaseState`) und überschreibt nichts.

### Profil-Universum

Eine Flächenkarte deiner Profile: Rolle, darin Profile, darin die Plugins jedes Profils. **Fläche =
Kontextgewicht.**

- Ein Plugin, das zwei oder mehr Profile laden, ist eingefärbt und mit `shared ×N` beschriftet;
  org-synchronisierte Plugins heißen zusätzlich `synced` und stehen nur in Profilen, die sie nennen
  (oder die keine Plugin-Liste haben und Claudes Einstellungen folgen).
- MCP-Server erscheinen im Warnton als „MCP estimated“; noch messende Plugins als schmale Kachel `…`,
  fehlgeschlagene als `?`.
- Die Reihenfolge ist die des Katalogs, nie das Gewicht: Nichts springt unter dem Mauszeiger, wenn
  eine Zahl eintrifft. Flächen sind ganze Prozent; die genauen Zahlen stehen in der Karte und in der
  Tabelle darunter (auch der Weg per Tastatur und bei schmaler Sidebar: ein Klick auf eine Zeile
  öffnet den Steckbrief; per Tastatur Tab auf die Tabelle, Pfeiltasten zur Zeile, Enter oder Leertaste).
- Die Karte passt in eine 320 px breite Sidebar: Profilnamen und Gewicht kürzen mit „…“, statt die
  Kachel zu verbreitern; eine Plugin-Kachel, die für eine Textzeile zu dünn ist, bleibt ohne
  Beschriftung (Steckbrief und Tabelle nennen das Plugin).
- **Klick auf ein Profil** öffnet den Steckbrief mit **Start in <Workspace>** (gleiche Dateien und
  gleicher Preflight wie bei einer Automation) und **Open in editor** (bei zentralen und
  Vorlagen-Profilen **View in editor**; ungespeicherte Änderungen im Editor werden vorher abgefragt).
  Start öffnet einen neuen Tab und holt ihn nach vorn, solange das Fenster noch diesen Workspace
  zeigt; wer während des Starts in einen anderen Workspace wechselt, bleibt dort (der Tab entsteht
  trotzdem im Start-Workspace). Seine Kopfzeile zeigt den **Profil-Chip** wie nach einem Start aus
  dem Picker, und der Lauf steht mit seinem Pane in `runs.json`.
- Beim Öffnen des Steckbriefs läuft der **Preflight vorab** (`profilePreflight`, schreibt und startet
  nichts). Solange er läuft oder einen Fehler findet, ist Start gesperrt; die Befunde stehen da, mit
  **Check again**. Warnungen lassen Start offen. Kann die Prüfung nicht laufen, bleibt Start offen und
  der Start prüft selbst.
- Start ist außerdem gesperrt, mit Grund, wenn kein Workspace offen ist, er remote oder in WSL liegt,
  das Profil an ein Konto gebunden ist oder sich seit dem Zeichnen der Karte geändert hat (dann lädt
  die Karte neu).
- Probleme mit dem **zentralen Ordner** (unlesbar, von anderen schreibbar, ungültige Datei, doppelte
  ID) stehen als Warnung über der Karte und im Steckbrief eines zentralen Profils.

### Sonnensystem

Dieselben Daten wie die Flächenkarte, als Grafik: die Sonne ist dein Konto, Rollen sind farbige
Sektoren, Profile Planeten, die Plugins eines Profils seine Monde (MCP-Server als ein bernsteinfarbener
Mond, geschätzt). **Fläche von Planet und Mond = Kontextgewicht.**

- Geteilte Plugins haben einen Ring, org-synchronisierte sind grau, messende oder ungemessene
  gestrichelt.
- Positionen folgen der Katalogreihenfolge und der Profilzahl, nie dem Gewicht: nichts verschiebt
  sich, wenn eine Messung eintrifft.
- Bis 8 Profile stehen auf einem Ring mit Namen, mehr auf zwei Ringen; dann nennt die Sonne den
  Planeten unter Zeiger oder Fokus. Höchstens 12 Monde je Planet (der Steckbrief listet alle Plugins).
- Ein Planet (Klick, oder Tab und Enter) öffnet denselben Steckbrief wie die Karte, mit Start und
  **Open in editor**. Eine Liste der Profile nach Rolle darunter ist der Weg für schmale Sidebar und
  Screenreader.
- Technisch ein HTML-Panel (isolierter Frame mit freiem SVG) statt eines Components-Panels; nur in
  der Desktop-App.

## Automations mit Profil

Im Automation-Editor wählt das Feld **Agent profile** (unter dem Agent) ein Profil oder keins; es
zeigt dasselbe Gewicht wie der Picker. CLI: `orca automations create|edit --agent-profile <id>`
(`--agent-profile=` entfernt es). Jeder Lauf schreibt die Profil-Dateien und startet mit den
Profil-Argumenten; kann das Ziel das Profil nicht tragen oder scheitert der Preflight, schlägt der
Lauf mit Grund fehl, statt ohne Profil zu starten. Angeboten nur für Claude-Terminal-Läufe ohne Bot
und ohne Session-Wiederverwendung. Das Terminal des Laufs (im bestehenden Workspace wie im je Lauf neu
angelegten) zeigt den **Profil-Chip** wie nach einem Start aus dem Picker, und der Lauf steht mit
seinem Pane in `runs.json`.

## Soll gegen Ist: Stats & Usage

Jeder Profil-Start landet in `<userData>/agent-profiles/runs.json` mit dem, was das Profil laden
sollte. Der erste Hook-Event des Panes ordnet den Lauf der Claude-Session zu. Hält gerade ein anderer
Leser `runs.json` offen (unter Windows scheitert dann das Ersetzen der Datei), wartet Orca kurz und
schreibt erneut; scheitert es trotzdem, versucht Orca es nach zwei Sekunden von selbst noch einmal,
auch ohne weiteres Ereignis, und immer mit der Zeit des ersten Ereignisses der Session (höchstens drei
Versuche je Pane und Session). In **Stats & Usage**
steht je Lauf Soll gegen Ist: geladene und tatsächlich benutzte Plugins, MCP-Server, Tools, Skills und
Subagents, und was angeboten, aber nie benutzt wurde. Je Profil: Anzahl Läufe und Median-Tokens.
Daraus speist sich auch der Nie-benutzt-Tipp im Editor.

## Grenzen (Stand dieser Seite)

- Das Plugin sitzt in der **rechten** Activity-Bar: Ein Plugin kann keinen Eintrag in der linken
  Sidebar beitragen.
- **„Dieses Plugin-Panel reagiert nicht mehr und wurde angehalten.“** Orca pingt ein Plugin-Panel alle
  10 s an, solange Panel und Fenster sichtbar sind, und hält es an, wenn eine Antwort länger als 5 s
  ausbleibt (Editor, Universum und Sonnensystem gleichermaßen). Seit dem Upstream-Sync vom 2026-12-23
  ([stablyai/orca#77531](https://github.com/stablyai/orca/pull/77531)) zählt die Frist erst, wenn Orcas
  Hauptprozess den Ping weitergegeben hat, und vor dem Anhalten fragt Orca ein zweites Mal nach: Hängt
  Orca selbst, etwa bei blockierender Datei-I/O, bleibt ein gesundes Panel stehen. Upstream hat das unter
  macOS gemessen, unter Windows ist es nicht geprüft. Die Meldung erscheint weiter, wenn das Panel selbst
  hängt oder 5 s lang keine Rechenzeit bekommt, während Orca normal läuft. Das Plugin kann sich nicht
  selbst neu laden. Abhilfe: in der rechten Seitenleiste einen anderen Tab wählen und zurück, oder
  **Ansicht → Neu laden**. Das Plugin neu zu laden, ohne dass sich seine Dateien geändert haben, holt das
  Panel nicht zurück. Eine Aktion „Panel neu laden“ an der Meldung fehlt noch:
  [stablyai/orca#48409](https://github.com/stablyai/orca/issues/48409); Analyse im Fork: #166.
- Prüfstand des Sonnensystems: gezeichnet und gestartet gegen eine nachgebaute Orca-Schnittstelle
  (`window.orca`) in Edge bei 320 und 480 px. In einer laufenden Orca-App belegt ist ein Lauf am
  2026-12-02 im Fork mit Dev-Profil (`%APPDATA%\orca-dev`): Das Panel lud mit den Profilen, der
  Steckbrief eines Profils ging auf, und **Start** öffnete einen Tab mit den Profil-Argumenten. Damals
  mischte das Panel bei deutscher UI Englisch und Deutsch, und der gestartete Tab hatte keinen
  Profil-Chip und wurde nicht aktiv. Beides ist behoben; Chip und aktiven Tab zeigte ein Start aus
  Sonnensystem und Universum am 2026-12-03 in einer laufenden App (#110, Dev-Build `main` 9b69e46075);
  ob das Panel dort durchgehend Deutsch sprach, hält der Nachweis nicht fest. Einmal ragte der
  Steckbrief nach einem Tab-Wechsel kurz rechts aus dem Panel.
  Ebenfalls offen in einer laufenden App: die Breiten 320 und 480 px und der Vergleich von hellem und
  dunklem Theme (in welchem Theme der Lauf war, ist nicht festgehalten).
- Ein übernommener Arbeitsbereichs- oder Plugin-Server ist ein Schnappschuss: Änderungen an der
  `.mcp.json`, ein Plugin-Update oder ein neuer Generationsordner eines synchronisierten Plugins (`~gN`)
  erreichen ihn nicht von selbst (die Startprüfung meldet ein verschobenes Skript); der Editor markiert
  ihn und kopiert ihn auf Wunsch neu. Kopie und Quelle findet er nur über den Namen (das Profil merkt sich
  nicht, woher eine Kopie stammt) und nur im fokussierten Arbeitsbereich und bei den installierten
  Plugins. Jeder eigene Server des Profils wird darum mit dem gleichnamigen freigegebenen Server des
  fokussierten Arbeitsbereichs verglichen, egal woher er stammt: Eine Kopie aus einem anderen
  Repository (gängige Namen wie `github` oder `postgres`) oder ein von Hand geschriebener Server gilt
  dort als veraltet, sobald die Config abweicht, und **Neu kopieren** ersetzt sie durch die Config
  dieses Arbeitsbereichs. Die Zeile nennt den Arbeitsbereich, mit dem verglichen wurde; stammt die
  Kopie aus einem anderen Repository, **nicht** neu kopieren. Nicht markiert wird ein Server, für den
  der fokussierte Arbeitsbereich keinen freigegebenen gleichnamigen Server hat und kein installiertes
  Plugin ihn anbietet (Kopie aus einem deinstallierten Plugin, nicht mehr freigegebener Server, ein
  anderer Arbeitsbereich ohne gleichnamigen Server). Nur bei Arbeitsbereichs-Kopien sagt die
  Markierung, ob sich der Befehl geändert hat; welcher Wert neu ist, zeigt sie nie. Relative Pfade
  einer Arbeitsbereichs-Config bleiben relativ zum Startordner.
- Ein übernommener Arbeitsbereichs-Server ist kein Projekt-Server des Repositorys mehr: Er startet in
  jedem Arbeitsbereich, in dem das Profil startet, und das Panel zeigt vor dem Kopieren nur seinen Namen,
  nicht seinen Befehl. Darum lässt der Editor nur Server kopieren, die du in Claude für diesen Ordner
  freigegeben hast (siehe Profil-Editor). Eine Freigabe, die erst später entzogen wird, erreicht die
  Kopie nicht.
- Die Freigabe liest der Editor nur aus den Dateien oben, nicht aus MDM- oder Registry-Richtlinien und
  nicht aus `~/.claude.json`. Eine Ablehnung dort wirkt darum nicht: Gibt eine gelesene Datei den Server
  frei, lässt der Editor ihn kopieren, auch wenn er dort abgelehnt ist (hier kann das Ergebnis lockerer
  sein als in Claude).
  Unter macOS und Linux legt Claude die `settings.local.json` in einem
  Repository an dessen Wurzel ab (bei einem Worktree im Haupt-Checkout): Startet der Arbeitsbereich in
  einem Unterordner oder Worktree, sieht der Editor diese Freigabe nicht und bietet den Server nicht an.
  Eine versionierte `settings.local.json` erkennt erst Main beim Speichern; das Panel bietet ihren
  Server an, das Speichern lehnt ab.
- Ein Token in Argumenten oder URL eines neuen Servers erkennt Orca nur am Namen: Der Wert nach
  `--token`, `--api-key` und ähnlichen Optionen und ein Query-Parameter wie `api_key` oder
  `access_token` müssen `${VARIABLE}`-Verweise sein (Claude füllt sie auch dort). Ein Token mitten im
  URL-Pfad oder unter einem anderen Namen wird gespeichert, wie es getippt ist.
- Texte folgen Orcas UI-Sprache (Deutsch für `de`, sonst Englisch), im Sonnensystem über
  `window.orca.locale`. Englisch bleiben die Panel-Titel in der Activity-Bar (das Manifest kennt keine
  Übersetzung), das Suffix „ (copy)“, die Preflight-Befunde und Ablehnungsgründe im Lauf-Protokoll
  einer Automation und in der Fehlermeldung beim Start sowie Orcas Fehlertext hinter einem gescheiterten
  Kartenstart.
- Der Start aus der Karte läuft über einen anderen Weg als der Picker; die Vereinheitlichung ist
  offen.
- Dass Claude bei einem Profil mit `permissionMode` wirklich in diesem Modus startet, ist nur an den
  Startargumenten geprüft, noch nicht in einer laufenden Claude-Sitzung.

Offene Weiterentwicklung steht in den Issues von metda11/orca, nicht hier.
