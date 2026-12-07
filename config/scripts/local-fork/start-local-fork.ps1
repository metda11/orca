<#
.SYNOPSIS
  Builds this Orca fork from the current checkout and starts it on Windows.

.DESCRIPTION
  -Mode Dev (default): runs `pnpm dev`. Uses the isolated dev profile (%APPDATA%\orca-dev),
  so it can run next to an installed Orca. Ends with Ctrl+C.
  Before that it builds the fork CLI (out\cli, what `orca` runs in the dev Orca's terminals) when
  out\cli is missing or a CLI source changed after the last build (see fork-cli-build.ps1); otherwise
  it skips that build. A failed CLI build warns and the dev build starts anyway.

  -Mode Packaged: runs `pnpm build:unpack` and starts dist\win-unpacked\Orca.exe.
  This is the real packaged app and shares the profile of the installed Orca (%APPDATA%\orca),
  so every running Orca must be closed first; otherwise the launch only focuses the running one.

.PARAMETER Mode
  Dev or Packaged.

.PARAMETER SkipInstall
  Skips `pnpm install`, even when node_modules is missing or older than pnpm-lock.yaml.

.PARAMETER SkipBuild
  Packaged only: starts the existing dist\win-unpacked\Orca.exe without rebuilding.

.PARAMETER SkipCli
  Dev only: skips the fork CLI build, even when out\cli is missing or older than its sources.
  (Packaged builds the CLI as part of `pnpm build:unpack`.)

.EXAMPLE
  pwsh config/scripts/local-fork/start-local-fork.ps1
.EXAMPLE
  pwsh config/scripts/local-fork/start-local-fork.ps1 -Mode Packaged
#>
[CmdletBinding()]
param(
  [ValidateSet('Dev', 'Packaged')]
  [string]$Mode = 'Dev',
  [switch]$SkipInstall,
  [switch]$SkipBuild,
  [switch]$SkipCli
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
Set-Location $repoRoot

function Invoke-Step {
  param([string]$Title, [string[]]$PnpmArgs)
  Write-Host "`n==> $Title (pnpm $($PnpmArgs -join ' '))" -ForegroundColor Cyan
  & pnpm @PnpmArgs
  if ($LASTEXITCODE -ne 0) {
    throw "'pnpm $($PnpmArgs -join ' ')' failed with exit code $LASTEXITCODE."
  }
}

# --- Prerequisites ---------------------------------------------------------
$packageJson = Get-Content (Join-Path $repoRoot 'package.json') -Raw | ConvertFrom-Json
$wantedNodeMajor = [int]($packageJson.engines.node -replace '[^\d].*$', '')
$wantedPnpm = ($packageJson.packageManager -replace '^pnpm@', '') -replace '\+.*$', ''

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js not found. Install Node $wantedNodeMajor (e.g. 'fnm install $wantedNodeMajor; fnm use $wantedNodeMajor')."
}
$nodeMajor = [int]((node --version) -replace '^v(\d+).*$', '$1')
if ($nodeMajor -ne $wantedNodeMajor) {
  Write-Warning "Node $(node --version) is active, the repo expects Node $wantedNodeMajor. Native modules may fail to build (fix: 'fnm use $wantedNodeMajor')."
}

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  throw "pnpm not found. Install it with 'npm install -g pnpm@$wantedPnpm' and rerun."
}
$pnpmVersion = (pnpm --version).Trim()
if ($pnpmVersion -ne $wantedPnpm) {
  Write-Warning "pnpm $pnpmVersion is active, the repo pins pnpm $wantedPnpm."
}

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
$commit = (git rev-parse --short HEAD).Trim()
$dirty = if (git status --porcelain) { ' (uncommitted changes included)' } else { '' }
Write-Host "Orca fork: $branch @ $commit$dirty, mode $Mode" -ForegroundColor Green

# --- Dependencies ----------------------------------------------------------
# Why: pnpm writes node_modules\.modules.yaml even when postinstall fails, so track success separately.
$installStamp = Join-Path $repoRoot 'node_modules\.local-fork-install-ok'
$lockFile = Join-Path $repoRoot 'pnpm-lock.yaml'
$needsInstall = -not (Test-Path $installStamp) -or
  ((Get-Item $lockFile).LastWriteTimeUtc -gt (Get-Item $installStamp).LastWriteTimeUtc)
if ($needsInstall -and -not $SkipInstall) {
  # Why: postinstall rebuilds native modules (node-pty etc.) and needs the VS C++ build tools.
  Invoke-Step 'Install dependencies' @('install', '--frozen-lockfile')
  Set-Content -Path $installStamp -Value (Get-Date -Format o)
}

# --- Fork CLI (Dev only) ---------------------------------------------------
# Why: pnpm dev writes out\bin\orca.cmd for the dev Orca's terminals but does not build the
# out\cli\index.js it runs, so every `orca` call there failed with MODULE_NOT_FOUND (#167).
if ($Mode -eq 'Dev') {
  . (Join-Path $PSScriptRoot 'fork-cli-build.ps1')
  $cliStamp = Join-Path $repoRoot 'node_modules\.local-fork-cli-build-ok'
  $cliReason = $null
  if ($SkipCli) {
    Write-Host "`n==> Fork CLI build skipped (-SkipCli); out\cli stays as it is." -ForegroundColor Cyan
  } else {
    $cliReason = Get-ForkCliBuildReason -RepoRoot $repoRoot -StampPath $cliStamp
    if (-not $cliReason) { Write-Host "`n==> Fork CLI is current (out\cli), build skipped." -ForegroundColor Cyan }
  }
  if ($cliReason) {
    Write-Host "`n==> Building fork CLI: $cliReason" -ForegroundColor Cyan
    $drift = @(Get-ForkCliBuildScriptDrift -RepoRoot $repoRoot)
    if ($drift.Count -gt 0) {
      Write-Warning "package.json changed '$($drift -join "', '")'; this start still runs the old steps of build:cli (fork-cli-build.ps1). Check whether a step is missing."
    }
    $cliStartedUtc = [DateTime]::UtcNow
    try {
      # Why: the steps of `pnpm run build:cli` without install-dev-cli.mjs (see fork-cli-build.ps1).
      Invoke-Step 'Build workspace packages' @('run', 'build:packages')
      Invoke-Step 'Compile CLI into out\cli' @('exec', 'node', 'config/scripts/cli-build/build-cli.mjs')
      Invoke-Step 'Write out\package.json' @('exec', 'node', 'config/scripts/cli-build/verify-cli-bin.mjs', '--fix-executable', '--fix-package-json')
      Set-ForkCliBuildStamp -StampPath $cliStamp -StartedUtc $cliStartedUtc
    } catch {
      # Why: the app is what this script starts, and pnpm dev neither typechecks nor needs the CLI; a type
      # error in work in progress must not block it. No stamp is written, so the next start builds again.
      Write-Warning "Fork CLI build failed: $($_.Exception.Message) The dev build starts anyway; 'orca' in its terminals runs the previous out\cli or fails with MODULE_NOT_FOUND. Fix the error and start again, or pass -SkipCli."
    }
  }
}

# --- Build and start -------------------------------------------------------
if ($Mode -eq 'Dev') {
  Invoke-Step 'Start dev build (Ctrl+C to quit)' @('dev')
  return
}

$exePath = Join-Path $repoRoot 'dist\win-unpacked\Orca.exe'
# Why: same appId and profile as the installed Orca; its single-instance lock would swallow this launch.
$running = Get-Process -Name 'Orca' -ErrorAction SilentlyContinue
if ($running) {
  $paths = ($running | ForEach-Object { $_.Path } | Where-Object { $_ } | Sort-Object -Unique) -join "`n  "
  throw "Orca is running and shares the packaged profile. Close it first, then rerun:`n  $paths"
}

if (-not $SkipBuild) {
  Invoke-Step 'Build packaged app (typecheck, native, electron-builder --dir)' @('build:unpack')
}
if (-not (Test-Path $exePath)) {
  throw "Packaged app not found at $exePath. Run without -SkipBuild."
}

Write-Host "`n==> Starting $exePath" -ForegroundColor Cyan
Write-Warning 'The packaged fork still checks the upstream update feed (stablyai/orca). Accepting an update there replaces the fork with upstream.'
Start-Process -FilePath $exePath -WorkingDirectory (Split-Path $exePath)
