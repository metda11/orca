# Evidence for metda11/orca#91

Dev Orca from a worktree on main 0b46dc0c75 (`pnpm dev --worktree-profile`, isolated profile), CLI `out/bin/orca-dev.cmd`.

`orca plugin dev load fork-plugins/agent-profile-editor` answered `approval_required` (trusted-worker, capability workspace:read, panels editor/universe/solar, fingerprint ap1-e467a64d960057d27f2605610c00df31 for this worktree folder). The approval was not given by the workflow; it is a human step.

91-scenario-*: `orca plugin shot fork-plugins/agent-profile-editor --panel universe --scenario central-warnings --width 320|480 --theme light|dark` with the window minimized. Result ok/settled/themeApplied true, but the PNG shows Orca's left sidebar in light theme, not the panel preview (see bugs in the workflow result).
