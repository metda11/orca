import { parseWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { splitWorktreeId } from '../../../shared/worktree/id'

const IDENTITY_PREFIX = 'identity:'

/**
 * The runtime selector for a workspace id as the plugin host gives it (`pluginWorkspaceId`):
 * `identity:<key>` as is, a `folder:` key or a raw `<repoId>::<path>` id behind `id:`. Null for
 * any other form, so the map refuses the start instead of guessing a workspace.
 */
export function mapWorkspaceSelector(workspaceId: string): string | null {
  if (workspaceId.startsWith(IDENTITY_PREFIX)) {
    // Why not `id:` in front: the runtime matches an identity only by this prefix (#155).
    return workspaceId.length > IDENTITY_PREFIX.length ? workspaceId : null
  }
  const key = parseWorkspaceKey(workspaceId)
  if (key) {
    return key.type === 'folder' ? `id:${workspaceId}` : null
  }
  const worktree = splitWorktreeId(workspaceId)
  return worktree?.repoId && worktree.worktreePath ? `id:${workspaceId}` : null
}
