<#
.SYNOPSIS
  Brings the current branch of this checkout up to date with its remote before the fork starts (#186).

.DESCRIPTION
  Dot-sourced by start-local-fork.ps1; tested by fork-git-update.test.ps1 (run by check.ps1).
  Update-ForkCheckout fetches the tracking remote and fast-forwards the current branch. It never
  merges, rebases, stashes or discards anything: a diverged branch, a working tree that blocks the
  fast-forward, a detached HEAD, a branch without upstream or no network only warn, and the start goes on
  with the checkout as it is. Returns the outcome as a string so callers and tests can tell the cases apart.
#>

function Update-ForkCheckout {
  param([Parameter(Mandatory)][string]$RepoRoot)

  $git = { param([string[]]$GitArgs) & git -C $RepoRoot @GitArgs 2>&1 }

  $branch = ((& $git @('rev-parse', '--abbrev-ref', 'HEAD')) | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) {
    Write-Warning 'Update skipped: not a Git checkout.'
    return 'skipped-not-a-repo'
  }
  if ($branch -eq 'HEAD') {
    Write-Host 'Update skipped: detached HEAD, nothing to follow.' -ForegroundColor Yellow
    return 'skipped-detached'
  }
  $upstream = ((& $git @('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')) | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Update skipped: branch '$branch' has no upstream (push it with -u to follow it)." -ForegroundColor Yellow
    return 'skipped-no-upstream'
  }

  $remote = $upstream.Split('/')[0]
  Write-Host "`n==> Update $branch from $upstream" -ForegroundColor Cyan
  & $git @('fetch', '--quiet', $remote) | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Update skipped: 'git fetch $remote' failed (offline?). Starting with the local state."
    return 'fetch-failed'
  }

  $behind = [int]((& $git @('rev-list', '--count', "HEAD..$upstream")) | Out-String).Trim()
  if ($behind -eq 0) {
    Write-Host "  $branch is up to date." -ForegroundColor Green
    return 'up-to-date'
  }

  $out = & $git @('merge', '--ff-only', $upstream)
  if ($LASTEXITCODE -ne 0) {
    Write-Warning ("Update failed: $branch cannot be fast-forwarded to $upstream ($behind behind). " +
      "Diverged branch or local changes in the way; resolve it by hand. Starting with the local state.`n" +
      (($out | Out-String).Trim()))
    return 'ff-failed'
  }
  Write-Host "  $branch fast-forwarded by $behind commit(s)." -ForegroundColor Green
  return 'updated'
}
