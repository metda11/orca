<#
.SYNOPSIS
  Tests for fork-bun-store.ps1 (Bun placeholder after a shared-store postinstall, #181). Run by check.ps1.

.DESCRIPTION
  Plain PowerShell without Pester. Builds a fake checkout and a fake pnpm store in a temp folder,
  links them with junctions (no admin rights needed) and checks detection and the folders it would
  remove. Also checks that Invoke-ForkCliBuild skips the build and warns instead of running a step.
  Exit code 1 on any failure.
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

$base = Join-Path ([System.IO.Path]::GetTempPath()) ("fork-bun-store-test-" + [guid]::NewGuid().ToString('N'))
$repo = Join-Path $base 'repo'
$links = Join-Path $base 'store\v11\links'
$bunHash = 'a' * 64
$ovenHash = 'b' * 64
$bunFolder = Join-Path $links "@\bun\1.4.4\$bunHash"
$ovenFolder = Join-Path $links "@oven\bun-windows-x64\1.4.4\$ovenHash"

function New-Junction {
  param([string]$Path, [string]$Target)
  New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
  New-Item -ItemType Junction -Path $Path -Target $Target | Out-Null
}
function Set-BunBinary {
  param([int]$Bytes)
  $exe = Join-Path $bunFolder 'node_modules\bun\bin\bun.exe'
  New-Item -ItemType Directory -Force -Path (Split-Path $exe) | Out-Null
  [System.IO.File]::WriteAllBytes($exe, [byte[]]::new($Bytes))
}

try {
  New-Item -ItemType Directory -Force -Path (Join-Path $ovenFolder 'node_modules\@oven\bun-windows-x64\bin') | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $bunFolder 'node_modules\bun\bin') | Out-Null
  New-Junction (Join-Path $repo 'node_modules\bun') (Join-Path $bunFolder 'node_modules\bun')
  New-Junction (Join-Path $repo 'node_modules\@oven\bun-windows-x64') (Join-Path $ovenFolder 'node_modules\@oven\bun-windows-x64')

  Write-Host 'fork-bun-store: detection'
  Set-BunBinary -Bytes 450
  $state = Get-ForkBunStoreState -RepoRoot $repo
  Assert-Equal 'placeholder is detected' ($null -ne $state) $true
  Assert-Equal 'both link folders are named for removal' (($state.StoreFolders | Sort-Object) -join '|') ((@($bunFolder, $ovenFolder) | Sort-Object) -join '|')
  Assert-Equal 'warning names the repair script' ((Format-ForkBunStoreWarning -State $state) -match 'repair-bun\.ps1') $true

  Write-Host 'fork-bun-store: a platform package that still has its binary stays'
  [System.IO.File]::WriteAllBytes((Join-Path $ovenFolder 'node_modules\@oven\bun-windows-x64\bin\bun.exe'), [byte[]]::new(8))
  $state = Get-ForkBunStoreState -RepoRoot $repo
  Assert-Equal 'only the bun link folder' (@($state.StoreFolders) -join '|') $bunFolder
  Remove-Item -LiteralPath (Join-Path $ovenFolder 'node_modules\@oven\bun-windows-x64\bin\bun.exe')

  Write-Host 'fork-bun-store: real binary and missing Bun'
  Set-BunBinary -Bytes (2MB)
  Assert-Equal 'real binary is fine' ($null -eq (Get-ForkBunStoreState -RepoRoot $repo)) $true
  Assert-Equal 'checkout without Bun is fine' ($null -eq (Get-ForkBunStoreState -RepoRoot (Join-Path $base 'empty'))) $true

  Write-Host 'fork-bun-store: link folder pattern'
  Assert-Equal 'a folder outside a store links tree is not removed' (Get-ForkBunLinkFolder -Target 'C:\work\node_modules\bun' -PackageSuffix 'bun') $null
  Assert-Equal 'a non-hash folder is not removed' (Get-ForkBunLinkFolder -Target "$links\@\bun\1.4.4\latest\node_modules\bun" -PackageSuffix 'bun') $null

  Write-Host 'fork-cli-build: skips the build while Bun is the placeholder'
  Set-BunBinary -Bytes 450
  $script:steps = 0
  $warnings = @(Invoke-ForkCliBuild -RepoRoot $repo -StampPath (Join-Path $repo 'stamp') -Step { $script:steps++ } 3>&1 |
    Where-Object { $_ -is [System.Management.Automation.WarningRecord] } | ForEach-Object { $_.Message })
  Assert-Equal 'no build step ran' $script:steps 0
  Assert-Equal 'warning names the cause' ((@($warnings) -join ' ') -match '#181') $true
  Assert-Equal 'no stamp was written' (Test-Path -LiteralPath (Join-Path $repo 'stamp')) $false
} finally {
  # Junctions first, so removing the tree never walks into a link target.
  Get-ChildItem -LiteralPath $repo -Recurse -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.LinkType } | ForEach-Object { $_.Delete() }
  Remove-Item -LiteralPath $base -Recurse -Force -ErrorAction SilentlyContinue
}

if ($script:failures -gt 0) {
  Write-Host "$script:failures test(s) failed." -ForegroundColor Red
  exit 1
}
Write-Host 'All fork-bun-store tests passed.' -ForegroundColor Green
