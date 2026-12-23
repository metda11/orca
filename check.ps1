<#
.SYNOPSIS
  Prüft die Fork-Bereiche (Agent-Profile, Claude-Plugins, Automations, unsere RPC-Teile, Settings, Profil-Plugin mit Editor und Universum, Start des Fixture-Servers, CLI-Bau in start.ps1): Typecheck und Tests.

.DESCRIPTION
  Aktiviert wie start.ps1 Node 24 per fnm für diese Sitzung. Vitest läuft mit
  --exclude '.claude/**', sonst zieht es .claude/worktrees mit und läuft in Out-of-Memory.
  Das Profil-Plugin (fork-plugins/agent-profile-editor, Panels Editor und Universum) bekommt eigene Schritte:
  der Root-Typecheck deckt es nicht ab, und sein gebündeltes dist/ muss zu den Quellen passen.

.PARAMETER SkipTypecheck
  Nur die Tests.

.PARAMETER Lint
  Zusätzlich pnpm run lint (bekannter Upstream-Rest: verify:localization-extraction).

.PARAMETER SkipInstall
  Kein pnpm install, auch wenn node_modules fehlt.

.EXAMPLE
  .\check.ps1
.EXAMPLE
  .\check.ps1 -SkipTypecheck
#>
[CmdletBinding()]
param(
  [switch]$SkipTypecheck,
  [switch]$Lint,
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$fnm = Get-Command fnm -ErrorAction SilentlyContinue
if (-not $fnm) {
  # Why: winget adds fnm to PATH only for new shells.
  $fnm = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Schniz.fnm*\fnm.exe" -ErrorAction SilentlyContinue |
    Select-Object -First 1
}
if ($fnm) {
  $fnmPath = if ($fnm -is [System.Management.Automation.CommandInfo]) { $fnm.Source } else { $fnm.FullName }
  & $fnmPath env --shell powershell | Out-String | Invoke-Expression
  & $fnmPath use 24 --install-if-missing
  if ($LASTEXITCODE -ne 0) { throw 'Node 24 ließ sich mit fnm nicht aktivieren.' }
}
foreach ($tool in 'node', 'pnpm') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "$tool nicht im PATH. Erst .\start.ps1 laufen lassen, das richtet Node und pnpm ein."
  }
}

function Invoke-Step {
  param([string]$Title, [scriptblock]$Run)
  Write-Host "> $Title" -ForegroundColor Cyan
  & $Run
  if ($LASTEXITCODE -ne 0) { throw "$Title fehlgeschlagen (Exit $LASTEXITCODE)" }
}

if (-not $SkipInstall -and -not (Test-Path -LiteralPath 'node_modules')) {
  Invoke-Step 'pnpm install' { pnpm install }
}

if (-not $SkipTypecheck) {
  Invoke-Step 'pnpm run typecheck' { pnpm run typecheck }
}

if ($Lint) {
  Write-Host '> pnpm run lint (bekannter Upstream-Rest: verify:localization-extraction)' -ForegroundColor Cyan
  pnpm run lint
  if ($LASTEXITCODE -ne 0) { Write-Warning "Lint meldet Fehler (Exit $LASTEXITCODE), siehe oben." }
}

Invoke-Step 'vitest (Fork-Bereiche)' {
  npx vitest run --config config/vitest.config.ts --exclude '.claude/**' `
    src/main/automations src/main/claude src/main/claude-usage/loadout src/shared/agent-profile `
    src/main/runtime/rpc/methods/claude-plugins src/shared/rpc-contract/claude-plugins `
    src/main/runtime/rpc/methods/automations `
    src/main/runtime/rpc/methods/agent-launch src/main/runtime/rpc/methods/lazy-rpc-method-registry.test.ts `
    src/shared/settings src/renderer/src/components/agent-profile `
    src/renderer/src/lib/agent-session/launch/profile src/cli/agent-profile-editor-client `
    src/main/ipc/plugins/profile-editor-target-ipc.test.ts `
    src/main/runtime/terminal/launch/launch-agent-terminal-pane.test.ts `
    src/main/runtime/workspaces/startup/startup-pane-key.test.ts `
    src/renderer/src/components/automations/authoring/automation-profile-weight.test.ts `
    config/scripts/component-fixtures
}

# Why: when .\start.ps1 builds the fork CLI (#167); plain PowerShell, Windows ships only Pester 3.4.
Invoke-Step 'Start: CLI-Bau-Entscheidung' { & (Join-Path $PSScriptRoot 'config/scripts/local-fork/fork-cli-build.test.ps1') }
# Why: Bun only as the npm placeholder after a postinstall in pnpm's shared store (#181).
Invoke-Step 'Start: Bun-Platzhalter erkennen' { & (Join-Path $PSScriptRoot 'config/scripts/local-fork/fork-bun-store.test.ps1') }
Invoke-Step 'Start: Branch vor dem Start nachziehen' { & (Join-Path $PSScriptRoot 'config/scripts/local-fork/fork-git-update.test.ps1') }

$editorPlugin = 'fork-plugins/agent-profile-editor'
Invoke-Step 'Profil-Plugin: Bundle passt zu den Quellen' { node "$editorPlugin/build.mjs" --check }
# Why: the root vitest only collects src/**, and src/ may not import the plugin (rootDir), so the plugin's
# own tests (test/) run with the plugin folder as root.
Invoke-Step 'Profil-Plugin: Tests' { npx vitest run --root $editorPlugin }
if (-not $SkipTypecheck) {
  Invoke-Step 'Profil-Plugin: Typecheck' { npx tsc -p $editorPlugin --noEmit }
}
if (Get-Command orca -ErrorAction SilentlyContinue) {
  Invoke-Step 'Profil-Plugin: orca plugin check' { orca plugin check $editorPlugin }
} else {
  Write-Warning 'orca nicht im PATH: orca plugin check übersprungen.'
}

Write-Host 'Alle Prüfungen grün.' -ForegroundColor Green
