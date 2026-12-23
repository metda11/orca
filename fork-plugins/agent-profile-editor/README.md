# Agent Profiles (editor and universe)

One Orca plugin with three panels in the right sidebar: the **editor** (below), the **universe** map
([further down](#profile-universe)) and the **solar system** ([after it](#profile-solar-system)). All read
the same catalog and weights through the plugin's worker.

## Editor

An Orca plugin panel to create, copy and edit **local** agent profiles. Plugins and
MCP servers are a switch list; next to each switch stands the weight it adds, a total bar on top moves
with every switch, and a plugin your recent runs never called gets a tip.

- Central and default profiles are read-only: the panel offers a copy. A default profile whose copy no longer
  matches its template (`outdated`, or `edited` by hand) gets **Reset to template**; an edited copy is first kept
  as the local profile `<id>-edited` (runtime method `claudePlugins.profileEditorResetDefault`). A profile linked to a Claude
  account is never changed (a copy drops the link). Saving only ever replaces the one local profile.
- Only the profile's name, group, description, permissions note, plugin list and MCP scope are edited.
  Model, permissions, tools and system prompt stay as they are.
- MCP servers: with **Load only profile servers** on, every server can be switched one by one: the
  profile's own, the workspace's (`.mcp.json` of the focused workspace) and every installed plugin's.
  Saving copies the config of a workspace or plugin server into the profile; the panel only sends the
  name and where it comes from, main reads and stores the config (it never reaches the panel). A plugin
  server is stored as `plugin_<plugin>_<server>`, so its tools keep the names Claude gives them when the
  plugin loads (`mcp__plugin_<plugin>_<server>__<tool>`), and `${CLAUDE_PLUGIN_ROOT}` is written out as the
  plugin's folder. **Add server** creates a new one (stdio: command and arguments; HTTP/SSE: URL);
  environment and header values are only `${VARIABLE}` references (`Bearer ${VARIABLE}` for a header),
  and so is a token after `--api-key` and the like in the arguments or a query parameter such as
  `api_key` in the URL; checked in the panel and again in main, and the form itself is not kept when the
  panel closes.
- Only approved workspace servers: a server of the `.mcp.json` can be copied only once you approved it in
  Claude for that very folder. Others are listed locked ("not approved in Claude for this folder"); an
  earlier pick can only be switched off. Approval is `enabledMcpjsonServers` or
  `enableAllProjectMcpServers: true` in your Claude settings (`settings.json` in the config folder), in
  managed settings (`managed-settings.json`, the cached `remote-settings.json`) or in the workspace's
  `.claude/settings.local.json` that Claude's prompt writes, the latter only while git does not track it
  (in any case of its name, nor in a `.claude` submodule) and `.claude` is a real folder. The
  repository's shared `.claude/settings.json` never approves; `disabledMcpjsonServers` anywhere locks
  the server. An approval in your own or managed settings covers every repository, as in Claude, so copy
  only from repositories you trust. Main checks again on save (refusal `unapproved_mcp_server`). Details:
  [docs/agent-profiles.md](../../docs/agent-profiles.md#profil-editor).
- Out-of-date copies: main compares each of the profile's own servers with the server the editor offers
  under the same name in the focused workspace (a plugin's `plugin_<plugin>_<server>`, an approved
  workspace server) and marks a copy whose config differs now **Copy out of date** (runtime method
  `claudePlugins.profileEditorMcpCopies`; the panel gets names, sources and the names of the keys that
  differ, never a value). The row names what it was compared with ("Compared by name with the .mcp.json
  of <workspace>" or "… with plugin <plugin>"). A workspace copy whose `command`, `args` or `url` differ
  gets a red mark and **Command changed in the .mcp.json** (#151); details in
  [docs/agent-profiles.md](../../docs/agent-profiles.md#profil-editor).
  **Copy again** has the save take the current config from that source (`fields.mcpServerRecopy`), with
  the same checks as a new pick, approval included; **Keep old copy** takes it back. After the save the
  copied servers lose their mark at once, even when the reload after it fails.
- Weights: measured (plugins, `claude plugin details`) and estimated (MCP, a flat 3,000 tokens per
  server) are shown apart. A switch recomputes the bar in the panel, without a request.
- The tip ("No skill, agent or MCP call detected in the last N runs") needs at least 3 recent runs of
  the profile (or the profile it was copied from) and usage tracking. Slash commands and hooks leave no
  trace, so it is a hint, not proof.
- Panel texts follow Orca's UI language: German for `de` (`de-DE`, `de-AT`, `de-CH`), English otherwise
  (`src/messages-en.ts`/`-de.ts`, `src/universe-messages-en.ts`/`-de.ts`,
  `src/solar-messages-en.ts`/`-de.ts`). The editor and the universe read it from `env.locale`; the solar
  system, an HTML panel, from `window.orca.locale` (`src/solar-catalogs.ts`), for its own texts and the
  ones it shares with the map. The panel titles in the right activity bar come from the manifest and stay
  English. Preflight findings are worded here from their code and values (`finding` in the universe
  catalogs); a finding from an older Orca without those values keeps main's English text. A refused
  start is worded from its code as well (`start` in the universe catalogs, rule
  `src/shared/agent-profile/universe/profile-start-failure-text.ts`): only a code this build does not
  know shows main's English `message`, and a failed launch puts Orca's own error text, which has no
  translation, behind a localized lead-in.

## Profile universe

The panel `Profile universe` is an area map of your profiles: roles, then profiles in them, then the plugins
each profile loads. **Area is context weight** (measured plugin tokens; MCP servers at a flat estimate, in the
warning tone and labelled "MCP estimated").

- A plugin that two or more profiles load is tinted and labelled `shared ×N`. An organization-synced plugin
  is labelled `synced`; a profile with a plugin list switches it like any other (#177), so it sits only in the
  profiles that name it, or that have no list and follow Claude's own settings (editor: an ordinary switch,
  badged “Organization”, or “Organization – off in Claude’s settings” while Claude switches it off). One the
  organization marks `required` (#179) loads in every profile; its editor switch is on and locked, badged
  “Organization – required, always loads”.
- A plugin still being measured is a thin tile with `…`; the map asks again every 3 s while one is measuring
  and the panel is visible. A failed or never-measured plugin is labelled `?` and not counted.
- The order is the catalog's, never the weight, so nothing moves under the pointer when a number arrives.
  Areas are whole percents and approximate; the exact numbers are in the card and in the table below the map
  (the table is also the keyboard and narrow-sidebar way to a profile: a click on a row opens its card;
  with the keyboard, Tab focuses the table, the arrow keys move the highlighted row, Enter or Space opens it).
- The map fits a 320 px sidebar: profile names and weights shorten with an ellipsis instead of widening
  their tile, and a plugin tile too thin for a line of text draws without a label (the card and table name
  it). The legend's badges carry only the short term; the explanation wraps beside them.
- Without weights (Orca unreachable, or the weights failed) all areas are equal. For SSH, WSL, paired-runtime
  or no workspace only the account's plugins are weighed, and the panel says so.
- A click on a profile opens its card: what it loads and weighs, what it switches off, permissions.
  **Start in <workspace>** opens a Claude terminal with the profile in the focused workspace, with the same
  file writing and preflight as an automation run. Start is closed, with the reason, when no workspace is
  open, the workspace is remote or in WSL, the profile is linked to a Claude account, or the profile changed
  since the map was drawn (the map then reloads). Opening the card runs the start's preflight in advance
  (`claudePlugins.profilePreflight`, reads only): Start stays closed while it runs and when it finds an error
  (the findings are listed, **Check again** asks anew); warnings are listed and Start stays open. When the
  check cannot run (older Orca, runtime down) the card says so and Start stays open: the start checks again
  and lists what it finds.
- Problems reading the central profile folder (`agentProfileCentralDir`: folder unreadable, writable by other
  users, an invalid file, a repeated profile id) show as a warning above the map and on a central profile's
  card, with the path or file name; a profile missing from the map is often explained there.
- **Open in editor** (**View in editor** for central and default profiles) shows the editor panel and selects
  the profile there; unsaved changes in the editor are asked about first.

Start goes through Orca's runtime socket (`claudePlugins.profileStart`), not through the host call
`agent.launch`, because that call takes no profile. The trusted-worker approval is what allows this, plus the
checks in Orca's main process (known profile, digest, local workspace, no account link). The worker never
posts the workspace id to a panel: the panel holds a fingerprint of it, and the worker starts only in the
workspace that still matches. The fingerprint is an HMAC of the id with a random key the worker keeps in the
plugin's own storage (`storage:own`); the worker never posts the key either. Orca stops an idle worker after
five minutes, and the next one reads the same key, so a map left open still starts in its workspace (#156).

For the key this is how the plugin is written, not a boundary Orca enforces: `storage:own` holds for every
surface of a plugin, so a panel could call `storage.get` itself (a workspace id that carries a path Orca keeps
from panels on its own). No panel does; panels never call `storage.*` (their drafts are panel state,
`persist: 'plugin'`, a separate file), and `test/panel-storage.test.ts` fails if a panel source starts to. Orca answers a storage file it cannot read
for the moment (a virus scanner holding it) like an empty one, so a worker that finds no key looks again
after 200 ms before it writes a new one. Only if Orca fails to read or write the storage (a host error, not
expected in normal use) does the worker use a key of its own; a map older than that worker is then refused as
"another workspace".

## Profile solar system

The panel `Profile solar system` (icon "globe") draws the map's data as a solar system: the sun is your
account, each **role** a coloured sector around it, each **profile** a planet in its role's sector and each
**plugin** it loads a satellite (MCP servers are one amber satellite, a flat estimate). **Area is context
weight**, for planets and satellites alike; a ringed satellite is a shared plugin, a grey one synced by the
organization, a dashed one still measuring or not measured.

- Positions follow the catalog's order and the number of profiles, never the weight: a measurement
  arriving grows or shrinks a body, it never moves one. Without weights all planets are the same size and
  have no satellites.
- Up to 8 profiles sit on one ring with their names under them; more go on two rings without names, and
  the sun shows the name and weight of the planet under the pointer or focus. A planet shows at most 12
  satellites (the rest as "+N", at most 240 on the whole drawing); the card lists every plugin.
- Click a planet, or Tab to it and press Enter, to open its card: role, weight, the plugins it loads,
  **Start in <workspace>** and **Open in editor**, with the same rules and refusals as the map's card. The
  list of profiles by role below the drawing is the narrow-sidebar and screen-reader way to every planet.
- It is an **HTML panel**, not a components panel, because only an HTML page can draw free SVG. It talks
  to the worker through `window.orca.plugin.request` (`universe.read`, `universe.start`,
  `universe.openEditor`), so it needs no new runtime method. Colours come from Orca's `--orca-*` theme
  variables; every text goes in as text, never as markup.
- Geometry: `layoutSolarSystem` in `src/shared/agent-profile/universe/profile-solar-layout.ts` (pure,
  tested). The page is `src/solar-panel.html` (copied to `dist/` by the build), the script
  `src/solar-panel.ts`, its own texts `src/solar-messages-en.ts`/`-de.ts`.

## Limits (as a plugin)

- The map lives in the right activity bar: a plugin cannot add an entry to the left sidebar
  (`contributes.sidebarCards` is reserved), and a components panel cannot draw free graphics (so the solar
  system is an HTML panel).
- The panels need Orca 1.4.248 or later (the `Box` component), the desktop app (components panels do not run
  in the browser client or on mobile) and the INNONAV fork of Orca (the runtime methods are fork code).
- "This plugin panel stopped responding and was suspended": since stablyai/orca#77531 (fork sync of
  2026-12-23) a stall of Orca's main process no longer suspends a healthy panel; the message still shows when
  the panel itself hangs, and the plugin cannot reload itself. How to bring the panel back:
  [docs/agent-profiles.md](../../docs/agent-profiles.md#grenzen-stand-dieser-seite) (Grenzen).

- MCP: a copied workspace or plugin server is a snapshot. A later change to the `.mcp.json`, a plugin update
  or a new generation folder of a synced plugin (`~gN`) does not reach it by itself (the start check reports
  a script that moved, `mcp_script_missing`); the editor marks it and copies it again on request. A copy is
  matched to its source by name only (the profile does not record where it came from), and only against
  the focused workspace and the installed plugins. So every own server is compared with the approved
  server of the same name in the focused workspace, wherever it came from: a copy from another repository
  (common names such as `github` or `postgres`) or a hand-written server counts as out of date there once
  the configs differ, and **Copy again** replaces it with this workspace's config. The row names the
  workspace it was compared with; do **not** copy again when the copy came from another repository. Not
  marked is a server that neither an approved server of the focused workspace nor an installed plugin
  offers under its name (a copy from an uninstalled plugin, a server no longer approved, another
  workspace without a server of that name). Only for a workspace copy does the mark say whether the
  command changed, and never what the new value is. Relative paths in a workspace config stay relative
  to the folder the agent starts in.
- A copied workspace server is no longer the repository's project server: it starts in every workspace
  the profile starts in, and before the copy the panel shows only its name, not its command, which is why
  only servers you approved in Claude for the folder can be copied. Withdrawing the approval later does
  not reach a copy.
- The approval is read from the files above only, not from MDM or registry policies nor from
  `~/.claude.json`, so a rejection there does not count: when a file above approves the server, the
  editor copies it although it is rejected there (which can come out looser than Claude). On macOS and
  Linux
  Claude keeps `settings.local.json` at the repository root (for a worktree in the main checkout): a
  workspace in a subfolder or worktree then shows the server as not approved.
- A token in a new server's arguments or URL is recognised by its name only: the value after `--token`,
  `--api-key` and similar flags and a query parameter such as `api_key` or `access_token` must be
  `${VARIABLE}` references (Claude fills them there too), and the URL holds no user or password. A token
  in the URL path or under another name is stored as typed.
- Workspace servers can only be picked in a workspace on this machine (not SSH, WSL or a paired runtime).
- The panel needs an open workspace and the desktop app. For SSH, WSL or paired-runtime workspaces only
  the account's plugins are weighed.
- It is not offered as a bundled Orca plugin (Orca bundles only its own publisher's), so it is loaded
  from this folder.

## Load it

1. Settings → Plugins → turn plugins on, then approve the plugin (it runs a worker with your
   account's access; it talks to Orca's local runtime like the `orca` CLI does). It asks to read
   workspaces (`workspace:read`) and for its own storage (`storage:own`, the key behind the map's
   workspace fingerprint); an update that adds a capability asks for approval again.
2. For development: Settings → Plugins → Development folders → `<repo>/fork-plugins/agent-profile-editor`,
   or `orca plugin dev load fork-plugins/agent-profile-editor --approve <fingerprint>`.
   Load the folder from the main checkout on `main`, not from a worktree, or the plugin code changes
   with the branch.
3. For users: `orca plugin install ./fork-plugins/agent-profile-editor` (key `local.agent-profile-editor`).
   Install again after an update.

The start picker's "Edit profiles" button opens the editor panel once the plugin is loaded and selects the
profile marked in the picker (unsaved changes are asked about first). Orca keeps that choice for one minute
and hands it to the editor once (`claudePlugins.profileEditorTakeTarget`); an editor that is already open
is told to look. The universe
and solar-system panels are in the same plugin: open them from the right activity bar (icons "layers" and
"globe").

## Rebuild

Orca loads the plugin without a build step, so the bundles in `dist/` are committed. After changing
`src/`, `src/shared/agent-profile/editor/` or `src/shared/agent-profile/universe/` run

```
node fork-plugins/agent-profile-editor/build.mjs
```

and commit `dist/`. `node fork-plugins/agent-profile-editor/build.mjs --check` fails when they are out
of date (`check.ps1` runs it). The Orca-runtime client and the code the panel and worker share live in
`src/cli/agent-profile-editor-client/` and `src/shared/agent-profile/editor/` with their tests (the repo's vitest collects them; not `orca plugin test`); types: `npx tsc -p fork-plugins/agent-profile-editor --noEmit`;
scenarios: `orca plugin check fork-plugins/agent-profile-editor`.

The plugin's own tests in `test/` run with `npx vitest run --root fork-plugins/agent-profile-editor`
(`check.ps1` does). Its `vitest.config.mts` resolves `orca`, `orca/jsx-runtime` and `orca/testing` to
the runtime and test kit in `resources/plugins/declarative/`, so a test can `mount` a panel with a
scenario from `src/panel.check.ts` (`test/panel-narrow-layout.test.ts` pins the rows that must wrap in a
320 px sidebar). Not `orca plugin test`: its Node runner refuses the panel's imports from `src/shared/`.

## Screenshots

Images of the panels for issues and reviews come from `orca plugin shot`. For fixed data, shoot a
scenario of the panel's check file (`src/panel.check.ts` for `editor`, `src/universe-panel.check.ts`
for `universe`):

```
orca plugin shot fork-plugins/agent-profile-editor --panel universe --scenario three-per-role --width 320 --theme dark --out <file>.png --json
```

- Orca's desktop app runs on this machine with its window minimized or hidden. Minimize it by hand; an
  agent never steers the user's window. With the window on screen Orca refuses (`invalid_argument`:
  "shot --scenario draws its preview inside Orca's window, so it needs the window hidden or minimized").
- Pass the plugin folder. The plugin need not be loaded or approved: the CLI runs the scenario itself,
  as `orca plugin check` does, and Orca only draws the tree it is sent, without looking up the plugin.
  That run is not sandboxed: the panel and the worker run on this machine with your user's access, and
  the worker reaches the running Orca through `orca-runtime.json` for any request the scenario does not
  stub (see the last point under [Look at every image](#look-at-every-image)).
- It shoots what is in `dist/`: the built panels and, for `universe`, the scenarios bundled in
  `dist/universe-panel.check.ts` (the editor's `dist/panel.check.ts` points at `src/panel.check.ts`).
  After changing `src/` run the [rebuild](#rebuild) first, or the image shows the old panel and a new
  `universe` scenario is unknown.
- Components panels only, so not `solar`. An unknown scenario name fails and lists the panel's scenarios.
- `--theme` always applies here and changes no setting. Without `--out` the PNG lands in the plugin
  folder's `.orca/shots/` (git-ignored).
- Without `--scenario`, `orca plugin shot <plugin-key> --panel <id>` shoots the live panel with your
  real profiles (also `solar`); the plugin must then be loaded and approved (see [Load it](#load-it)).
  Orca does not refuse it with the window on screen, but then it opens the right sidebar there, switches
  it to the panel and leaves it there (`--width` resizes it while it shoots), and `--theme` does not apply
  (`themeApplied: false` with a `themeReason`). So minimize the window by hand for this shot too. Its
  images show real profile, plugin and MCP server names and paths: check them for customer and personal
  data before posting them in this public repository.

### Look at every image

A scenario shot can return an old frame of Orca's window instead of the preview without noticing:
the command still answers `settled: true` (always, for a scenario shot), no `errors` and, with
`--theme`, `themeApplied: true`. The PNG then shows
Orca's left sidebar (logo, search, projects; at 480 px also the start of the tab bar) in the theme
the window last had. On 2026-12-01 this happened to 4 of 6 shots in a dev Orca on `main` 0b46dc0c75
(branch `evidence/91-live`; the 480 px shots without a theme and with `--theme dark` of the same run
were right). The 8 shots of 2026-12-02 in the installed Orca 1.4.287 were all right (branch
`evidence/81-82-plugin-shots`). So:

- Look at each PNG before using it: it must show the panel, e.g. its heading "Profile universe".
- Two shots that differ only in `--theme` but are byte-identical are an old frame.
- Shoot again. Every scenario of both panels (also in `orca plugin check`, which `check.ps1` runs)
  stubs each request its panel sends without a press, and the editor's also stub `editor.save` and
  `editor.resetDefault`, so a shot changes nothing in Orca, the plugin or its data. Before #141 the
  editor's left out `editor.takeTarget`, which the panel asks for when it mounts: the worker then took a
  profile Orca held for the editor after the start picker's "Edit profiles" (one minute, handed out
  once), and the real editor did not jump to it. `test/panel-check-stubs.test.ts` fails when a scenario
  leaves out a request again.

Why, read from the code (the shot code is the same in Orca 1.4.287 and in this fork, unchanged
upstream as of 2026-12-02): Orca draws the preview over everything at the window's top-left corner
(`PluginShotReplaySurface.tsx`), where the left sidebar is. Before capturing it waits until the
preview has a size in the DOM and for two animation frames, which fall back to a 100 ms timer when a
hidden window does not tick them (`plugin-view-replay.ts`, `plugin-view-panel-settle.ts`). The
capture (`capturePage(rect, { stayHidden: true })` in `src/main/plugins/view/plugin-view-capture.ts`)
then gets the last frame the window composited; if the minimized window has not composited since
the preview appeared, that is the old window content (the old images of 2026-12-01 show earlier
relative times in the sidebar, and the 320 px light and dark ones are byte-identical). Its only retry is for a near-empty frame
(`looksBlank`). Neither flag looks at the image: `settled` is always `true` for a scenario shot, and
`themeApplied` (only with `--theme`) reads the theme class in the DOM.

Not the cause: a missing plugin approval (the replay never looks the plugin up, and the right shots
of 2026-12-01 came from the same run, where `orca plugin dev load` still answered
`approval_required`) and `--theme` (the dark 480 px shot is dark). Not found out: why the window did
not paint in time on 2026-12-01. The dev build there runs the same shot code and Electron (45.4.1) as 1.4.287; its window
was minimized with `ShowWindow(SW_MINIMIZE)` from another process, on 2026-12-02 by hand. Not
reproduced.

Fork rules and the upstream sync checklist: [CLAUDE.md](../../CLAUDE.md#profil-editor-orca-plugin).
