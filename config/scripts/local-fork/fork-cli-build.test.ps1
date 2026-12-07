<#
.SYNOPSIS
  Tests for fork-cli-build.ps1 (when the dev start builds the fork CLI). Run by check.ps1.

.DESCRIPTION
  Plain PowerShell without Pester (only Pester 3.4 ships with Windows). Builds a fake checkout in
  a temp folder, sets file times explicitly and checks the decision. Also checks that the real
  package.json still has the build:cli steps the start mirrors; after an upstream sync that changed
  them, adjust start-local-fork.ps1 and fork-cli-build.ps1. Exit code 1 on any failure.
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

try {
  $stamp = Join-Path $root 'node_modules\.local-fork-cli-build-ok'
  foreach ($relative in 'package.json', 'pnpm-lock.yaml', 'config\tsconfig.cli.json', 'src\cli\index.ts',
    'src\shared\a.ts', 'src\main\b.ts', 'src\packages\process-host\src\c.ts') {
    New-TestFile $relative $t0
  }

  Write-Host 'Decision'
  Assert-Equal 'out\cli missing' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) 'out\cli\index.js is missing'
  New-TestFile 'out\cli\index.js' $t0
  Assert-Equal 'out\package.json missing' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) 'out\package.json is missing'
  New-TestFile 'out\package.json' $t0
  Assert-Equal 'no stamp (e.g. built by hand)' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) 'no finished CLI build recorded by this script'

  New-TestFile 'node_modules\.local-fork-cli-build-ok' $t0.AddHours(1)
  Assert-Equal 'current' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) $null

  New-TestFile 'src\packages\process-host\dist\c.js' $t0.AddHours(2)
  New-TestFile 'src\packages\process-host\node_modules\dep\index.js' $t0.AddHours(2)
  Assert-Equal 'dist and node_modules are no inputs' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) $null

  foreach ($relative in 'src\cli\index.ts', 'src\main\b.ts', 'src\packages\process-host\src\c.ts', 'pnpm-lock.yaml') {
    Set-TestTime $relative $t0.AddHours(2)
    Assert-Equal "stale after $relative changed" (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) "$relative changed after the last CLI build"
    Set-TestTime $relative $t0
  }
  New-TestFile 'src\shared\new-file.ts' $t0.AddHours(2)
  Assert-Equal 'stale after a new source file' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) 'src\shared\new-file.ts changed after the last CLI build'
  Remove-Item -LiteralPath (Join-Path $root 'src\shared\new-file.ts')
  Remove-Item -LiteralPath (Join-Path $root 'out\cli\index.js')
  Assert-Equal 'out\cli deleted after a build' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) 'out\cli\index.js is missing'
  New-TestFile 'out\cli\index.js' $t0

  Write-Host 'Stamp'
  $started = $t0.AddHours(3)
  Set-TestTime 'src\cli\index.ts' $started.AddMinutes(1)
  Set-ForkCliBuildStamp -StampPath $stamp -StartedUtc $started
  Assert-Equal 'stamp carries the start time' (Get-Item -LiteralPath $stamp).LastWriteTimeUtc $started
  Assert-Equal 'file saved during the build stays stale' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) 'src\cli\index.ts changed after the last CLI build'
  Set-ForkCliBuildStamp -StampPath $stamp -StartedUtc $started.AddMinutes(2)
  Assert-Equal 'current after the next build' (Get-ForkCliBuildReason -RepoRoot $root -StampPath $stamp) $null

  Write-Host 'Mirrored build:cli steps'
  $realRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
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
