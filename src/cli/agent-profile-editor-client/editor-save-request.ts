import type {
  AgentProfileSaveRequest,
  AgentProfileSaveResult
} from '../../shared/agent-profile/editor/agent-profile-editor-types'
import { mcpSourceFolders } from '../../shared/agent-profile/editor/agent-profile-mcp-sources'
import { profileWeightsTarget } from '../../shared/agent-profile/editor/agent-profile-weights-target'

type WorkspaceRow = { path: string; hostId: string | null }

/** The folders whose `.mcp.json` and plugins the editor may have read servers from: open workspaces on this machine. */
export function readableWorkspaceFolders(workspaces: readonly WorkspaceRow[]): Set<string> {
  const folders = new Set<string>()
  for (const workspace of workspaces) {
    const target = profileWeightsTarget(workspace)
    if ('cwd' in target.params) {
      folders.add(target.params.cwd)
    }
  }
  return folders
}

/**
 * The worker's check before a save goes to main: every folder a server source names must be a
 * workspace Orca has open on this machine, so the panel cannot make main read any other folder.
 * Null lets the save through; otherwise the refusal to answer with.
 */
export async function refuseForeignMcpFolders(
  request: AgentProfileSaveRequest,
  listWorkspaces: () => Promise<readonly WorkspaceRow[]>
): Promise<Extract<AgentProfileSaveResult, { ok: false }> | null> {
  const folders = mcpSourceFolders(request.fields.mcpServerSources ?? {})
  if (folders.length === 0) {
    return null
  }
  const readable = readableWorkspaceFolders(await listWorkspaces().catch(() => []))
  return folders.every((folder) => readable.has(folder))
    ? null
    : { ok: false, reason: 'unknown_mcp_server' }
}
