# Evidence for metda11/orca#89

Screenshots only (no code). Dev Orca from a worktree on main 0b46dc0c75 (`pnpm dev --worktree-profile`, isolated profile), driven over CDP. The file explorer in the right sidebar is greyed out (home folder listing).

Test setup inside the dev instance: `tab.newAgent.claude` bound to Ctrl+Shift+F9 (Windows has no default binding for New Agent), default agent set to Claude so the floating workspace shows its Claude button, for case 4 `nativeChatProviders.claude = true`. All reverted afterwards.
