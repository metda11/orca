import { parseWslUncPath } from '../../file-access/wsl-paths'

export type ProfileWeightsTarget =
  | { params: { cwd: string } }
  | {
      params: Record<string, never>
      /** Weighs the account's plugins only: the workspace's own `.mcp.json` is not considered. */
      scope: 'account-only'
      reason: 'ssh' | 'runtime' | 'wsl' | 'no-workspace'
    }

const accountOnly = (reason: 'ssh' | 'runtime' | 'wsl' | 'no-workspace'): ProfileWeightsTarget => ({
  params: {},
  scope: 'account-only',
  reason
})

/**
 * Where `claudePlugins.weights` reads from. Only a workspace on this machine has a folder the
 * host can read; SSH, paired runtimes and WSL (a different Claude home) get the account alone.
 */
export function profileWeightsTarget(
  workspace: { path: string; hostId: string | null } | null
): ProfileWeightsTarget {
  if (!workspace) {
    return accountOnly('no-workspace')
  }
  const { hostId, path } = workspace
  if (hostId !== null && hostId !== 'local') {
    return accountOnly(hostId.startsWith('ssh:') ? 'ssh' : 'runtime')
  }
  return parseWslUncPath(path) ? accountOnly('wsl') : { params: { cwd: path } }
}
