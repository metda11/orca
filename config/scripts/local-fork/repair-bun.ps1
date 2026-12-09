<#
.SYNOPSIS
  Repairs the Bun devDependency when its binary is only the npm placeholder (#181).

.DESCRIPTION
  Cause and detection: fork-bun-store.ps1. Removes the pnpm store link folders of `bun` and of the
  emptied platform package (@oven/bun-<platform>), then runs `pnpm install --frozen-lockfile`, which
  rebuilds both from the store and reruns Bun's postinstall. Only folders inside a pnpm store's
  `links` tree whose name is a 64-digit hash are removed. Close a running dev Orca first if pnpm
  reports locked files.
#>
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'fork-bun-store.ps1')
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path

$state = Get-ForkBunStoreState -RepoRoot $repoRoot
if (-not $state) {
  Write-Host 'Bun is installed with its binary; nothing to repair.' -ForegroundColor Green
  return
}
if ($state.StoreFolders.Count -eq 0) {
  throw "Bun is only the placeholder ($($state.Placeholder)), but no pnpm store link folder was found to remove. Run pnpm install and check node_modules\bun by hand."
}
foreach ($folder in $state.StoreFolders) {
  Write-Host "Removing pnpm store link folder: $folder"
  Remove-Item -LiteralPath $folder -Recurse -Force -Confirm:$false
}
Push-Location $repoRoot
try {
  & pnpm install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { throw "pnpm install --frozen-lockfile failed with exit code $LASTEXITCODE." }
} finally {
  Pop-Location
}
$after = Get-ForkBunStoreState -RepoRoot $repoRoot
if ($after) { throw "Bun is still only the placeholder after the repair ($($after.Placeholder))." }
Write-Host 'Bun repaired.' -ForegroundColor Green
