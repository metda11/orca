<#
.SYNOPSIS
  Tests for fork-git-update.ps1 (update of the current branch before the start). Run by check.ps1.

.DESCRIPTION
  Plain PowerShell without Pester. Builds a bare origin and clones in a temp folder and checks every
  outcome of Update-ForkCheckout with real git. Exit code 1 on any failure.
#>
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'fork-git-update.ps1')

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

$root = Join-Path ([System.IO.Path]::GetTempPath()) ("fork-git-update-test-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $root | Out-Null

function Invoke-Git {
  param([string]$Dir, [string[]]$GitArgs)
  $out = & git -C $Dir -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false @GitArgs 2>&1
  if ($LASTEXITCODE -ne 0) { throw "git $($GitArgs -join ' ') failed in ${Dir}: $out" }
  return $out
}
function New-Commit {
  param([string]$Dir, [string]$File, [string]$Content)
  Set-Content -LiteralPath (Join-Path $Dir $File) -Value $Content
  Invoke-Git $Dir @('add', $File) | Out-Null
  Invoke-Git $Dir @('commit', '-q', '-m', "change $File") | Out-Null
}
function New-Clone {
  param([string]$Name)
  $dir = Join-Path $root $Name
  Invoke-Git $root @('clone', '-q', $origin, $dir) | Out-Null
  return $dir
}
function Get-Head { param([string]$Dir) ((Invoke-Git $Dir @('rev-parse', 'HEAD')) | Out-String).Trim() }

try {
  $origin = Join-Path $root 'origin.git'
  Invoke-Git $root @('init', '-q', '--bare', '-b', 'main', $origin) | Out-Null
  $seed = New-Clone 'seed'
  Invoke-Git $seed @('checkout', '-q', '-B', 'main') | Out-Null
  New-Commit $seed 'a.txt' '1'
  Invoke-Git $seed @('push', '-q', '-u', 'origin', 'main') | Out-Null

  $work = New-Clone 'work'
  $WarningPreference = 'SilentlyContinue'

  Assert-Equal 'up to date' (Update-ForkCheckout -RepoRoot $work *>&1 | Select-Object -Last 1) 'up-to-date'

  New-Commit $seed 'b.txt' '2'
  Invoke-Git $seed @('push', '-q', 'origin', 'main') | Out-Null
  Assert-Equal 'fast-forwards' (Update-ForkCheckout -RepoRoot $work *>&1 | Select-Object -Last 1) 'updated'
  Assert-Equal 'head moved to origin' (Get-Head $work) (Get-Head $seed)

  New-Commit $work 'local.txt' 'mine'
  Assert-Equal 'local commits ahead are fine' (Update-ForkCheckout -RepoRoot $work *>&1 | Select-Object -Last 1) 'up-to-date'

  New-Commit $seed 'c.txt' '3'
  Invoke-Git $seed @('push', '-q', 'origin', 'main') | Out-Null
  $before = Get-Head $work
  Assert-Equal 'diverged is refused' (Update-ForkCheckout -RepoRoot $work *>&1 | Select-Object -Last 1) 'ff-failed'
  Assert-Equal 'diverged leaves the branch alone' (Get-Head $work) $before

  Invoke-Git $work @('checkout', '-q', '-b', 'no-upstream') | Out-Null
  Assert-Equal 'no upstream is skipped' (Update-ForkCheckout -RepoRoot $work *>&1 | Select-Object -Last 1) 'skipped-no-upstream'

  Invoke-Git $work @('checkout', '-q', '--detach') | Out-Null
  Assert-Equal 'detached HEAD is skipped' (Update-ForkCheckout -RepoRoot $work *>&1 | Select-Object -Last 1) 'skipped-detached'

  Invoke-Git $work @('checkout', '-q', 'main') | Out-Null
  Invoke-Git $work @('remote', 'set-url', 'origin', (Join-Path $root 'missing.git')) | Out-Null
  Assert-Equal 'unreachable remote only warns' (Update-ForkCheckout -RepoRoot $work *>&1 | Select-Object -Last 1) 'fetch-failed'

  $plain = Join-Path $root 'plain'
  New-Item -ItemType Directory -Path $plain | Out-Null
  Assert-Equal 'no repo is skipped' (Update-ForkCheckout -RepoRoot $plain *>&1 | Select-Object -Last 1) 'skipped-not-a-repo'
} finally {
  Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}

if ($script:failures -gt 0) {
  Write-Host "$script:failures check(s) failed." -ForegroundColor Red
  exit 1
}
Write-Host 'All checks passed.'
