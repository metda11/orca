<#
.SYNOPSIS
  Builds the fork CLI (out\cli) for the dev start when it is missing or stale, and records a finished build.

.DESCRIPTION
  Dot-sourced by start-local-fork.ps1; no side effects when loaded. pnpm dev writes out\bin\orca.cmd
  for the dev Orca's terminals, but not the out\cli\index.js that wrapper runs (#167).
  Tests: fork-cli-build.test.ps1 (run by check.ps1).
#>
. (Join-Path $PSScriptRoot 'fork-bun-store.ps1')

function Get-ForkCliBuildScriptDrift {
  # Returns the names of package.json scripts that no longer match the steps Invoke-ForkCliBuild mirrors.
  param([Parameter(Mandatory)][string]$RepoRoot)
  # Why: the start runs the steps of `pnpm run build:cli` without install-dev-cli.mjs. On Windows that script
  # does nothing today; leaving it out keeps a later version that writes outside the repository (as it does on
  # macOS/Linux: /usr/local/bin/orca-dev) out of every start. A changed script here may mean a missing step.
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
  # Returns the newest of -Files and of the files below -Directories that the CLI build reads,
  # as @{ Path; LastWriteTimeUtc } with Path relative to RepoRoot, or $null.
  param(
    [Parameter(Mandatory)][string]$RepoRoot,
    [string[]]$Directories = @(),
    [string[]]$Files = @()
  )
  # Why: config/tsconfig.build.cli.json emits no tests, bot evals or process-host fixtures, so a change there
  # cannot make out\cli stale; dist and node_modules are outputs or junctions into the shared pnpm store.
  $skippedDirectories = 'src\cli\bot-automation-eval', 'src\cli\bot-orchestration-eval', 'src\packages\process-host\src\__fixtures__'
  $skippedNames = 'node_modules', 'dist'
  $skippedFilePattern = '\.(test|spec)\.tsx?$'
  # Why: Substring instead of Path.GetRelativePath, which Windows PowerShell 5.1 (.NET Framework) lacks.
  $rootLength = [System.IO.Path]::GetFullPath($RepoRoot).TrimEnd('\', '/').Length

  $newest = $null
  foreach ($relative in $Files) {
    $file = [System.IO.FileInfo]::new((Join-Path $RepoRoot $relative))
    if ($file.Exists -and (-not $newest -or $file.LastWriteTimeUtc -gt $newest.LastWriteTimeUtc)) { $newest = $file }
  }
  $pending = [System.Collections.Generic.Stack[System.IO.DirectoryInfo]]::new()
  foreach ($relative in $Directories) {
    $directory = [System.IO.DirectoryInfo]::new((Join-Path $RepoRoot $relative))
    if ($directory.Exists) { $pending.Push($directory) }
  }
  while ($pending.Count -gt 0) {
    try {
      foreach ($entry in $pending.Pop().EnumerateFileSystemInfos()) {
        if ($entry -is [System.IO.DirectoryInfo]) {
          $isLink = ($entry.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0
          $isSkipped = $skippedNames -contains $entry.Name -or $skippedDirectories -contains $entry.FullName.Substring($rootLength + 1)
          if (-not $isLink -and -not $isSkipped) { $pending.Push($entry) }
        } elseif ($entry.Name -notmatch $skippedFilePattern -and (-not $newest -or $entry.LastWriteTimeUtc -gt $newest.LastWriteTimeUtc)) {
          $newest = $entry
        }
      }
    } catch [System.IO.DirectoryNotFoundException] {
      # Why: a parallel build's temporary folder (e.g. process-host's .dist-staging-*) can vanish during the scan.
    }
  }
  if (-not $newest) { return $null }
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

  # Why: the build compiles src\cli and src\shared and only the src\main files they import; the stamp lists
  # those (Set-ForkCliBuildStamp). A newly imported src\main file shows up through the changed importer.
  $mainInputs = @(Get-Content -LiteralPath $StampPath | Select-Object -Skip 1 | Where-Object { $_ -like 'src\main\*' })
  foreach ($relative in $mainInputs) {
    if (-not [System.IO.File]::Exists((Join-Path $RepoRoot $relative))) { return "$relative was removed after the last CLI build" }
  }
  $directories = @('src\cli', 'src\shared', 'src\packages', 'src\types')
  # Why: a stamp without that list (older start, or no out\main output recognised) counts all of src\main.
  if ($mainInputs.Count -eq 0) { $directories += 'src\main' }
  # Why: package.json and the lockfile set version and compiler; the tsconfigs and scripts define the build.
  $files = @('package.json', 'pnpm-lock.yaml', 'config\tsconfig.cli.json', 'config\tsconfig.build.cli.json',
    'config\scripts\cli-build\build-cli.mjs', 'config\scripts\cli-build\verify-cli-bin.mjs') + $mainInputs

  $newest = Get-ForkCliNewestInput -RepoRoot $RepoRoot -Directories $directories -Files $files
  if ($newest -and $newest.LastWriteTimeUtc -gt $builtUtc) { return "$($newest.Path) changed after the last CLI build" }
  $null
}

function Set-ForkCliBuildStamp {
  # Records a finished build: dated to its start, so a file saved during the build counts as newer, and
  # listing the src\main files it compiled (one per line after the start time).
  param(
    [Parameter(Mandatory)][string]$RepoRoot,
    [Parameter(Mandatory)][string]$StampPath,
    [Parameter(Mandatory)][datetime]$StartedUtc
  )
  # Why: tsc writes every file it emits, unchanged ones too, so the out\main files written since the build
  # started are the compiled src\main modules; the rest is electron-vite output of the last pnpm dev, which
  # replaces out\main again right after this. If out\cli\index.js was not rewritten, that does not hold, and
  # no list is kept (all of src\main counts then).
  $sources = [System.Collections.Generic.List[string]]::new()
  $cliEntry = [System.IO.FileInfo]::new((Join-Path $RepoRoot 'out\cli\index.js'))
  $mainOutput = [System.IO.DirectoryInfo]::new((Join-Path $RepoRoot 'out\main'))
  if ($cliEntry.Exists -and $cliEntry.LastWriteTimeUtc -ge $StartedUtc -and $mainOutput.Exists) {
    $outputLength = $mainOutput.FullName.TrimEnd('\').Length
    foreach ($file in $mainOutput.EnumerateFiles('*', [System.IO.SearchOption]::AllDirectories)) {
      if ($file.LastWriteTimeUtc -lt $StartedUtc) { continue }
      $stem = 'src\main' + $file.FullName.Substring($outputLength, $file.FullName.Length - $outputLength - $file.Extension.Length)
      $extensions = switch ($file.Extension) {
        '.js' { '.ts', '.tsx', '.js' }
        '.mjs' { '.mts', '.mjs' }
        '.cjs' { '.cts', '.cjs' }
        '.json' { '.json' }
        default { @() }
      }
      foreach ($extension in $extensions) {
        if ([System.IO.File]::Exists((Join-Path $RepoRoot "$stem$extension"))) { $sources.Add("$stem$extension"); break }
      }
    }
  }
  $sources.Sort([System.StringComparer]::OrdinalIgnoreCase)
  Set-Content -LiteralPath $StampPath -Value (@($StartedUtc.ToString('o')) + $sources)
  (Get-Item -LiteralPath $StampPath).LastWriteTimeUtc = $StartedUtc
}

function Invoke-ForkCliBuild {
  # Builds out\cli before pnpm dev when Get-ForkCliBuildReason asks for it. Only warns, never throws.
  param(
    [Parameter(Mandatory)][string]$RepoRoot,
    [Parameter(Mandatory)][string]$StampPath,
    # Runs one step as (title, pnpm arguments) and throws when it fails: Invoke-Step of start-local-fork.ps1.
    [Parameter(Mandatory)][scriptblock]$Step
  )
  # Why: the app is what the start is for, and pnpm dev neither typechecks nor needs the CLI; neither a failed
  # check nor a type error in work in progress may block it. Without a new stamp the next start tries again.
  $drift = @()
  try {
    $reason = Get-ForkCliBuildReason -RepoRoot $RepoRoot -StampPath $StampPath
    if ($reason) { $drift = @(Get-ForkCliBuildScriptDrift -RepoRoot $RepoRoot) }
  } catch {
    Write-Warning "Could not check whether the fork CLI is current: $($_.Exception.Message) Building it to be safe."
    $reason = 'the check failed'
  }
  if (-not $reason) {
    Write-Host "`n==> Fork CLI is current (out\cli), build skipped." -ForegroundColor Cyan
    return
  }
  Write-Host "`n==> Building fork CLI: $reason" -ForegroundColor Cyan
  if ($drift.Count -gt 0) {
    Write-Warning "package.json changed '$($drift -join "', '")'; this start still runs the old steps of build:cli (fork-cli-build.ps1). Check whether a step is missing."
  }
  # Why: build-cli.mjs typechecks with Bun on Windows; with the placeholder it fails with a hint
  # ("run pnpm install") that does not help here (#181). Name the real cause and its repair instead.
  $bunState = $null
  try { $bunState = Get-ForkBunStoreState -RepoRoot $RepoRoot } catch { $bunState = $null }
  if ($bunState) {
    Write-Warning "Fork CLI not built: $(Format-ForkBunStoreWarning -State $bunState) The dev build starts anyway; 'orca' in its terminals runs the previous out\cli or fails with MODULE_NOT_FOUND."
    return
  }
  $startedUtc = [DateTime]::UtcNow
  try {
    & $Step 'Build workspace packages' @('run', 'build:packages')
    & $Step 'Compile CLI into out\cli' @('exec', 'node', 'config/scripts/cli-build/build-cli.mjs')
    & $Step 'Write out\package.json' @('exec', 'node', 'config/scripts/cli-build/verify-cli-bin.mjs', '--fix-executable', '--fix-package-json')
    Set-ForkCliBuildStamp -RepoRoot $RepoRoot -StampPath $StampPath -StartedUtc $startedUtc
  } catch {
    Write-Warning "Fork CLI build failed: $($_.Exception.Message) The dev build starts anyway; 'orca' in its terminals runs the previous out\cli or fails with MODULE_NOT_FOUND. Fix the error and start again, or pass -SkipCli."
  }
}
