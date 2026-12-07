<#
.SYNOPSIS
  Decides whether the dev start must build the fork CLI (out\cli) and records a finished build.

.DESCRIPTION
  Dot-sourced by start-local-fork.ps1; no side effects when loaded. pnpm dev writes out\bin\orca.cmd
  for the dev Orca's terminals, but not the out\cli\index.js that wrapper runs (#167).
  Tests: fork-cli-build.test.ps1 (run by check.ps1).
#>

function Get-ForkCliBuildScriptDrift {
  # Returns the names of package.json scripts that no longer match the steps start-local-fork.ps1 mirrors.
  param([Parameter(Mandatory)][string]$RepoRoot)
  # Why: the start runs the steps of `pnpm run build:cli` without install-dev-cli.mjs, which only links
  # /usr/local/bin/orca-dev on macOS/Linux (a no-op on Windows); the dev Orca's terminals do not need it.
  # A changed script upstream means the mirrored steps may be missing one.
  $expected = [ordered]@{
    'build:cli'          = 'pnpm run build:packages && node config/scripts/cli-build/build-cli.mjs && pnpm run prepare:cli-output'
    'prepare:cli-output' = 'node config/scripts/cli-build/verify-cli-bin.mjs --fix-executable --fix-package-json && node config/scripts/development/setup/install-dev-cli.mjs'
  }
  $scripts = (Get-Content -LiteralPath (Join-Path $RepoRoot 'package.json') -Raw | ConvertFrom-Json).scripts
  foreach ($name in $expected.Keys) {
    $actual = $scripts.PSObject.Properties[$name]
    if (-not $actual -or $actual.Value -ne $expected[$name]) { $name }
  }
}

function Get-ForkCliNewestInput {
  # Returns the newest file the compiled CLI depends on, as @{ Path; LastWriteTimeUtc }, or $null.
  param([Parameter(Mandatory)][string]$RepoRoot)
  # Why: config/tsconfig.cli.json compiles src/cli and src/shared and pulls src/main files in through
  # imports; src/packages holds @orca/process-host; package.json and the lockfile set version and compiler.
  $directories = 'src\cli', 'src\shared', 'src\main', 'src\packages', 'src\types'
  $files = 'package.json', 'pnpm-lock.yaml', 'config\tsconfig.cli.json', 'config\tsconfig.build.cli.json',
    'config\scripts\cli-build\build-cli.mjs', 'config\scripts\cli-build\verify-cli-bin.mjs'
  # Why: build outputs are no inputs; node_modules entries are junctions into the shared pnpm store.
  $skippedNames = 'node_modules', 'dist'

  $newest = $null
  foreach ($relative in $files) {
    $file = [System.IO.FileInfo]::new((Join-Path $RepoRoot $relative))
    if ($file.Exists -and (-not $newest -or $file.LastWriteTimeUtc -gt $newest.LastWriteTimeUtc)) { $newest = $file }
  }
  $pending = [System.Collections.Generic.Stack[System.IO.DirectoryInfo]]::new()
  foreach ($relative in $directories) {
    $directory = [System.IO.DirectoryInfo]::new((Join-Path $RepoRoot $relative))
    if ($directory.Exists) { $pending.Push($directory) }
  }
  while ($pending.Count -gt 0) {
    foreach ($entry in $pending.Pop().EnumerateFileSystemInfos()) {
      if ($entry -is [System.IO.DirectoryInfo]) {
        $isLink = ($entry.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0
        if (-not $isLink -and $skippedNames -notcontains $entry.Name) { $pending.Push($entry) }
      } elseif (-not $newest -or $entry.LastWriteTimeUtc -gt $newest.LastWriteTimeUtc) {
        $newest = $entry
      }
    }
  }
  if (-not $newest) { return $null }
  # Why: Substring instead of Path.GetRelativePath, which Windows PowerShell 5.1 (.NET Framework) lacks.
  $rootLength = [System.IO.Path]::GetFullPath($RepoRoot).TrimEnd('\', '/').Length
  @{ Path = $newest.FullName.Substring($rootLength + 1); LastWriteTimeUtc = $newest.LastWriteTimeUtc }
}

function Get-ForkCliBuildReason {
  # Returns why out\cli must be built, or $null when the last recorded build is newer than every input.
  param(
    [Parameter(Mandatory)][string]$RepoRoot,
    [Parameter(Mandatory)][string]$StampPath
  )
  foreach ($output in 'out\cli\index.js', 'out\package.json') {
    if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot $output) -PathType Leaf)) { return "$output is missing" }
  }
  if (-not (Test-Path -LiteralPath $StampPath -PathType Leaf)) { return 'no finished CLI build recorded by this script' }
  $builtUtc = (Get-Item -LiteralPath $StampPath).LastWriteTimeUtc
  $newest = Get-ForkCliNewestInput -RepoRoot $RepoRoot
  if ($newest -and $newest.LastWriteTimeUtc -gt $builtUtc) { return "$($newest.Path) changed after the last CLI build" }
  $null
}

function Set-ForkCliBuildStamp {
  # Records a finished build with the time it started, so a file saved during the build counts as newer.
  param(
    [Parameter(Mandatory)][string]$StampPath,
    [Parameter(Mandatory)][datetime]$StartedUtc
  )
  Set-Content -LiteralPath $StampPath -Value $StartedUtc.ToString('o')
  (Get-Item -LiteralPath $StampPath).LastWriteTimeUtc = $StartedUtc
}
