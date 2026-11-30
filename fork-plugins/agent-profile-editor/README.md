# Agent Profile Editor

An Orca plugin panel in the right sidebar to create, copy and edit **local** agent profiles. Plugins and
MCP servers are a switch list; next to each switch stands the weight it adds, a total bar on top moves
with every switch, and a plugin your recent runs never called gets a tip.

- Central and default profiles are read-only: the panel offers a copy. A profile linked to a Claude
  account is never changed (a copy drops the link). Saving only ever replaces the one local profile.
- Only the profile's name, group, description, permissions note, plugin list and MCP scope are edited.
  Model, permissions, tools and system prompt stay as they are.
- Weights: measured (plugins, `claude plugin details`) and estimated (MCP, a flat 3,000 tokens per
  server) are shown apart. A switch recomputes the bar in the panel, without a request.
- The tip ("No skill, agent or MCP call detected in the last N runs") needs at least 3 recent runs of
  the profile (or the profile it was copied from) and usage tracking. Slash commands and hooks leave no
  trace, so it is a hint, not proof.
- Panel texts are English only, like the start picker.

## Limits (as a plugin)

- MCP: only plugins, the "Load only profile servers" scope and the profile's own servers can be
  switched. Servers of the workspace `.mcp.json` and of plugins are listed, not switched one by one, and
  creating new server configs is not part of the editor.
- A default profile whose template changed cannot be reset here (the panel only copies it).
- The panel needs an open workspace and the desktop app. For SSH, WSL or paired-runtime workspaces only
  the account's plugins are weighed.
- It is not offered as a bundled Orca plugin (Orca bundles only its own publisher's), so it is loaded
  from this folder.

## Load it

1. Settings → Plugins → turn plugins on, then approve the plugin (it runs a worker with your
   account's access; it talks to Orca's local runtime like the `orca` CLI does).
2. For development: Settings → Plugins → Development folders → `<repo>/fork-plugins/agent-profile-editor`,
   or `orca plugin dev load fork-plugins/agent-profile-editor --approve <fingerprint>`.
   Load the folder from the main checkout on `main`, not from a worktree, or the plugin code changes
   with the branch.
3. For users: `orca plugin install ./fork-plugins/agent-profile-editor` (key `local.agent-profile-editor`).
   Install again after an update.

The start picker's "Edit profiles" button opens the panel once the plugin is loaded.

## Rebuild

Orca loads the plugin without a build step, so the bundles in `dist/` are committed. After changing
`src/` or `src/shared/agent-profile/editor/` run

```
node fork-plugins/agent-profile-editor/build.mjs
```

and commit `dist/`. `node fork-plugins/agent-profile-editor/build.mjs --check` fails when they are out
of date (`check.ps1` runs it). The Orca-runtime client and the code the panel and worker share live in
`src/cli/agent-profile-editor-client/` and `src/shared/agent-profile/editor/` with their tests (the repo's vitest collects them; not `orca plugin test`); types: `npx tsc -p fork-plugins/agent-profile-editor --noEmit`;
scenarios: `orca plugin check fork-plugins/agent-profile-editor`.

Fork rules and the upstream sync checklist: [CLAUDE.md](../../CLAUDE.md#profil-editor-orca-plugin).
