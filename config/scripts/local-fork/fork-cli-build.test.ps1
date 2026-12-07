<#
.SYNOPSIS
  Tests for fork-cli-build.ps1 (when the dev start builds the fork CLI). Run by check.ps1.

.DESCRIPTION
  Plain PowerShell without Pester (only Pester 3.4 ships with Windows). Builds a fake checkout in
  a temp folder, sets file times explicitly and checks the decision, the stamp and the build flow with
  fake steps (no pnpm). Also checks that the real package.json still has the build:cli steps the start
  mirrors; after an upstream sync that changed them, adjust fork-cli-build.ps1. Exit code 1 on any failure.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'fork-cli-build.ps1')

$script:failures = 0
function Assert-Equal {
  param([string]$Name, $Actual, $Expected)
  if ($Actual -ceq $Expected) {
    Write-Host "  ok   $Name"
  } else {
    Write-Host "  FAIL $Name`n       expected: $Expected`n       actual:   $Actual" -ForegroundColor Red
    $script:failures++
  }
}

$t0 = [DateTime]::new(2026, 1, 1, 12, 0, 0, [DateTimeKind]::Utc)
$root = Join-Path ([System.IO.Path]::GetTempPath()) ("fork-cli-build-test-" + [guid]::NewGuid().ToString('N'))
$realRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path

function New-TestFile {
  param([string]$Relative, [datetime]$WrittenUtc, [string]$Content = 'x')
  $path = Join-Path $root $Relative
  New-Item -ItemType Directory -Force -Path (Split-Path $path) | Out-Null
  Set-Content -LiteralPath $path -Value $Content
  (Get-Item -LiteralPath $path).LastWriteTimeUtc = $WrittenUtc
}
function Set-TestTime {
  param([string]$Relative, [datetime]$WrittenUtc)
  (Get-Item -LiteralPath (Join-Path $root $Relative)).LastWriteTimeUtc = $WrittenUtc
}
function Get-Reason { Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp }
# Runs Invoke-ForkCliBuild with the given fake step; returns its warnings (wrap the call in @()),
# the steps land in $steps.
function Invoke-TestBuild {
  param([scriptblock]$Step)
  $steps.Clear()
  Invoke-ForkCliBuild -RepoRoot $root -StampPath $stamp -Step $Step 3>&1 6>$null |
    Where-Object { $_ -is [System.Management.Automation.WarningRecord] } | ForEach-Object { $_.Message }
}
$steps = [System.Collections.Generic.List[string]]::new()
$recordStep = { param([string]$Title, [string[]]$PnpmArgs) $steps.Add($PnpmArgs -join ' ') }
$failingStep = { param([string]$Title, [string[]]$PnpmArgs) throw "'pnpm $($PnpmArgs -join ' ')' failed with exit code 1." }

try {
  $stamp = Join-Path $root 'node_modules\.local-fork-cli-build-ok'
  foreach ($relative in 'pnpm-lock.yaml', 'config\tsconfig.cli.json', 'src\cli\index.ts',
    'src\shared\a.ts', 'src\main\b.ts', 'src\main\sub\c.tsx', 'src\main\vite-only.ts', 'src\packages\process-host\src\c.ts') {
    New-TestFile $relative $t0
  }
  # Why: real scripts, so the build flow below sees no drift.
  Copy-Item -LiteralPath (Join-Path $realRoot 'package.json') -Destination (Join-Path $root 'package.json')
  Set-TestTime 'package.json' $t0

  Write-Host 'Decision'
  Assert-Equal 'out\cli missing' (Get-Reason) 'out\cli\index.js is missing'
  New-TestFile 'out\cli\index.js' $t0
  Assert-Equal 'out\package.json missing' (Get-Reason) 'out\package.json is missing'
  New-TestFile 'out\package.json' $t0
  Assert-Equal 'no stamp (e.g. built by hand)' (Get-Reason) 'no finished CLI build recorded by this script'

  # A stamp without a list of src\main files (written by an older start) counts all of src\main.
  New-TestFile 'node_modules\.local-fork-cli-build-ok' $t0.AddHours(1) '2026-01-01T13:00:00.0000000Z'
  Assert-Equal 'current' (Get-Reason) $null

  New-TestFile 'src\packages\process-host\dist\c.js' $t0.AddHours(2)
  New-TestFile 'src\packages\process-host\node_modules\dep\index.js' $t0.AddHours(2)
  Assert-Equal 'dist and node_modules are no inputs' (Get-Reason) $null
  foreach ($relative in 'src\cli\index.test.ts', 'src\shared\a.spec.tsx', 'src\main\b.test.ts',
    'src\cli\bot-automation-eval\harness.ts', 'src\cli\bot-orchestration-eval\harness.ts',
    'src\packages\process-host\src\__fixtures__\child.ts') {
    New-TestFile $relative $t0.AddHours(2)
    Assert-Equal "no input: $relative (not emitted by the CLI build)" (Get-Reason) $null
  }

  foreach ($relative in 'src\cli\index.ts', 'src\main\b.ts', 'src\packages\process-host\src\c.ts', 'pnpm-lock.yaml') {
    Set-TestTime $relative $t0.AddHours(2)
    Assert-Equal "stale after $relative changed" (Get-Reason) "$relative changed after the last CLI build"
    Set-TestTime $relative $t0
  }
  New-TestFile 'src\shared\new-file.ts' $t0.AddHours(2)
  Assert-Equal 'stale after a new source file' (Get-Reason) 'src\shared\new-file.ts changed after the last CLI build'
  Remove-Item -LiteralPath (Join-Path $root 'src\shared\new-file.ts')
  Remove-Item -LiteralPath (Join-Path $root 'out\cli\index.js')
  Assert-Equal 'out\cli deleted after a build' (Get-Reason) 'out\cli\index.js is missing'
  New-TestFile 'out\cli\index.js' $t0

  Write-Host 'Stamp'
  $started = $t0.AddHours(3)
  # tsc output of this build, and electron-vite output of the last pnpm dev, which is older.
  New-TestFile 'out\cli\index.js' $started.AddSeconds(20)
  New-TestFile 'out\main\b.js' $started.AddSeconds(20)
  New-TestFile 'out\main\sub\c.js' $started.AddSeconds(20)
  New-TestFile 'out\main\vite-only.js' $t0.AddHours(1)
  Set-TestTime 'src\cli\index.ts' $started.AddMinutes(1)
  Set-ForkCliBuildStamp -RepoRoot $root -StampPath $stamp -StartedUtc $started
  Assert-Equal 'stamp carries the start time' (Get-Item -LiteralPath $stamp).LastWriteTimeUtc $started
  Assert-Equal 'stamp lists the compiled src\main files' ((Get-Content -LiteralPath $stamp | Select-Object -Skip 1) -join ',') 'src\main\b.ts,src\main\sub\c.tsx'
  Assert-Equal 'file saved during the build stays stale' (Get-Reason) 'src\cli\index.ts changed after the last CLI build'
  Set-TestTime 'src\cli\index.ts' $t0
  Assert-Equal 'current with a list' (Get-Reason) $null

  Set-TestTime 'src\main\vite-only.ts' $started.AddHours(1)
  Assert-Equal 'src\main file the CLI does not compile is no input' (Get-Reason) $null
  Set-TestTime 'src\main\vite-only.ts' $t0
  Set-TestTime 'src\main\sub\c.tsx' $started.AddHours(1)
  Assert-Equal 'stale after a listed src\main file changed' (Get-Reason) 'src\main\sub\c.tsx changed after the last CLI build'
  Remove-Item -LiteralPath (Join-Path $root 'src\main\sub\c.tsx')
  Assert-Equal 'stale after a listed src\main file was removed' (Get-Reason) 'src\main\sub\c.tsx was removed after the last CLI build'
  New-TestFile 'src\main\sub\c.tsx' $t0

  Set-TestTime 'out\cli\index.js' $t0
  Set-ForkCliBuildStamp -RepoRoot $root -StampPath $stamp -StartedUtc $started
  Assert-Equal 'no list when out\cli\index.js was not rewritten' (@(Get-Content -LiteralPath $stamp).Count) 1

  Write-Host 'Build flow (fake steps)'
  Set-ForkCliBuildStamp -RepoRoot $root -StampPath $stamp -StartedUtc $started
  $warnings = @(Invoke-TestBuild $recordStep)
  Assert-Equal 'current: no step, no warning' "$($steps.Count)/$($warnings.Count)" '0/0'

  Set-TestTime 'src\cli\index.ts' $started.AddHours(1)
  $before = [DateTime]::UtcNow
  $warnings = @(Invoke-TestBuild $recordStep)
  Assert-Equal 'stale: the steps of build:cli without install-dev-cli.mjs' ($steps -join '|') ('run build:packages|exec node config/scripts/cli-build/build-cli.mjs|' +
    'exec node config/scripts/cli-build/verify-cli-bin.mjs --fix-executable --fix-package-json')
  Assert-Equal 'stale: no warning' $warnings.Count 0
  Assert-Equal 'stale: stamp dated to this build' ((Get-Item -LiteralPath $stamp).LastWriteTimeUtc -ge $before) $true

  Remove-Item -LiteralPath $stamp
  $warnings = @(Invoke-TestBuild $failingStep)
  Assert-Equal 'failed step: warns, does not throw' (@($warnings | Where-Object { $_ -like 'Fork CLI build failed:*' }).Count) 1
  Assert-Equal 'failed step: no stamp' (Test-Path -LiteralPath $stamp) $false

  function Get-ForkCliBuildReason { throw [System.IO.DirectoryNotFoundException]::new('Could not find a part of the path.') }
  $warnings = @(Invoke-TestBuild $recordStep)
  . (Join-Path $PSScriptRoot 'fork-cli-build.ps1')
  Assert-Equal 'failed check: warns, does not throw' (@($warnings | Where-Object { $_ -like 'Could not check whether the fork CLI is current:*' }).Count) 1
  Assert-Equal 'failed check: builds to be safe' $steps.Count 3

  Write-Host 'Mirrored build:cli steps'
  Assert-Equal 'package.json of this checkout' (@(Get-ForkCliBuildScriptDrift -RepoRoot $realRoot) -join ',') ''
  Set-Content -LiteralPath (Join-Path $root 'package.json') -Value '{"scripts":{"build:cli":"pnpm run build:packages && node something-new.mjs"}}'
  Assert-Equal 'changed and missing scripts' (@(Get-ForkCliBuildScriptDrift -RepoRoot $root) -join ',') 'build:cli,prepare:cli-output'
} finally {
  Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}

if ($script:failures -gt 0) {
  Write-Host "$($script:failures) check(s) failed." -ForegroundColor Red
  exit 1
}
Write-Host 'All checks passed.' -ForegroundColor Green
# Why: check.ps1 calls this script with & and reads $LASTEXITCODE, which a plain end would leave as it was.
exit 0
