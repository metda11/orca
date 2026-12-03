# Live evidence for #95 (2026-12-03)

Jump from the start picker ("Profile bearbeiten" / "Edit profiles") to the profile editor with the marked profile.

Environment: dev build of `main` 9f76ba5039 (`pnpm dev`, own dev profile), Windows, German UI,
plugin `local.agent-profile-editor` approved by the user. Driven through the GUI with `orca computer`.
Workspace: an empty test repository "livetest". No Claude was started in this step.

The terminal prompt line in every image is blacked out (it showed a local user path).

| Case | Result | Images |
|---|---|---|
| a) Editor panel closed (right sidebar hidden, explorer tab active): mark `zz-livetest`, "Profile bearbeiten" | Picker closes, right sidebar opens on the editor with `zz-livetest` (ID zz-livetest) | `95-a1-*`, `95-a2-*` |
| b) Editor panel open on `zz-livetest`: mark `Review (no edits)`, "Profile bearbeiten" | Open editor switches to `Review (no edits)` (ID orca-review) | `95-b1-*`, `95-b2-*` |
| c) Unsaved change in `zz-livetest` description, picker: mark `Plan only`, "Profile bearbeiten" | Editor asks "Ungespeicherte Änderungen verwerfen?" (Verwerfen / Weiter bearbeiten); "Weiter bearbeiten" keeps the draft on `zz-livetest`; "Änderungen verwerfen" restores the saved text, nothing saved | `95-c1-*` to `95-c4-*` |
