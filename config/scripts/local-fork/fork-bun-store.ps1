# Detects and repairs a Bun devDependency whose binary is only the npm placeholder (#181).
#
# Why: pnpm 12 links packages from a shared store (<store>\v11\links\...). Bun's postinstall
# (install.js, optimizeBun) moves bun.exe out of the platform package (@oven/bun-<platform>) into
# bun\bin. The platform package's folder is shared, so the next time pnpm builds a new bun link
# folder (another hash, e.g. after the dependency graph changed), that link finds an empty bin and
# its postinstall fails: node_modules\bun\bin\bun.exe stays the 450-byte placeholder and every
# script that needs Bun (build-cli.mjs, the typecheck) stops with "Bun ... from devDependencies is
# missing". Seen 2026-12-09 with pnpm 12.18.0 and bun 1.4.4. `pnpm install` alone does not help;
# removing the two link folders lets pnpm rebuild both from the store.

# The npm placeholder is a few hundred bytes; the real binary is about 110 MB.
$script:ForkBunPlaceholderMaxBytes = 1MB

function Get-ForkBunLinkFolder {
  # The store folder named by its hash that holds a pnpm link, or $null when $Target is not one.
  param(
    [Parameter(Mandatory)][string]$Target,
    [Parameter(Mandatory)][string]$PackageSuffix
  )
  $pattern = '^(?<folder>.*\\links\\[^\\]+\\[^\\]+\\[^\\]+\\[0-9a-f]{64})\\node_modules\\' + [regex]::Escape($PackageSuffix) + '$'
  $match = [regex]::Match($Target, $pattern)
  if ($match.Success) { return $match.Groups['folder'].Value }
  return $null
}

function Get-ForkBunStoreState {
  # $null when Bun is fine or not installed; otherwise what is broken and the store folders to remove.
  param([Parameter(Mandatory)][string]$RepoRoot)
  $bunDir = Join-Path $RepoRoot 'node_modules\bun'
  $exe = Join-Path $bunDir 'bin\bun.exe'
  if (-not (Test-Path -LiteralPath $exe)) { $exe = Join-Path $bunDir 'bin\bun' }
  if (-not (Test-Path -LiteralPath $exe)) { return $null }
  if ((Get-Item -LiteralPath $exe).Length -gt $script:ForkBunPlaceholderMaxBytes) { return $null }

  $folders = [System.Collections.Generic.List[string]]::new()
  $bunLink = Get-Item -LiteralPath $bunDir
  if ($bunLink.LinkType -and $bunLink.Target) {
    $folder = Get-ForkBunLinkFolder -Target ([string]@($bunLink.Target)[0]) -PackageSuffix 'bun'
    if ($folder) { $folders.Add($folder) }
  }
  $ovenDir = Join-Path $RepoRoot 'node_modules\@oven'
  if (Test-Path -LiteralPath $ovenDir) {
    foreach ($platform in Get-ChildItem -LiteralPath $ovenDir -Directory -Filter 'bun-*') {
      $binDir = Join-Path $platform.FullName 'bin'
      $hasBinary = (Test-Path -LiteralPath (Join-Path $binDir 'bun.exe')) -or (Test-Path -LiteralPath (Join-Path $binDir 'bun'))
      if ($hasBinary -or -not ($platform.LinkType -and $platform.Target)) { continue }
      $folder = Get-ForkBunLinkFolder -Target ([string]@($platform.Target)[0]) -PackageSuffix "@oven\$($platform.Name)"
      if ($folder) { $folders.Add($folder) }
    }
  }
  return [pscustomobject]@{ Placeholder = $exe; StoreFolders = @($folders) }
}

function Format-ForkBunStoreWarning {
  param([Parameter(Mandatory)]$State)
  return "Bun from devDependencies is only the npm placeholder ($($State.Placeholder)); its postinstall " +
    "found no binary in the shared pnpm store (#181). Repair: .\config\scripts\local-fork\repair-bun.ps1 " +
    "(removes the broken store link folders and runs pnpm install --frozen-lockfile)."
}
