# Evidence for metda11/orca#95

Dev Orca from a worktree on main 0b46dc0c75 (`pnpm dev --worktree-profile`, isolated profile), CLI `out/bin/orca-dev.cmd`.

`orca plugin dev load fork-plugins/agent-profile-editor` answered `approval_required` (trusted-worker, capability workspace:read, panels editor/universe/solar, fingerprint ap1-e467a64d960057d27f2605610c00df31 for this worktree folder). The approval was not given by the workflow; it is a human step.

95-1: picker without the editor plugin shows the hint to load it instead of the Edit profiles link.
