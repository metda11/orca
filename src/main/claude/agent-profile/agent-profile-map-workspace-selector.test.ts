import { describe, expect, it } from 'vitest'
import { pluginWorkspaceId } from '../../../shared/plugins/workers/plugin-host-api-workspace-methods'
import { folderIdOfSelector } from '../../../shared/workspace/identity/workspace-scope'
import { pluginWorkspaceSelector } from '../../plugins/workers/host-api/plugin-host-runtime-call'
import { mapWorkspaceSelector } from './agent-profile-map-workspace-selector'

describe('mapWorkspaceSelector', () => {
  // Every form `workspace.list` and `workspace.readContext` give a workspace, built by the host's own
  // `pluginWorkspaceId`, so a new form there shows up here instead of as a refused start (#155).
  it.each([
    [
      'a worktree with an identity',
      { id: 'repo-1::C:\\work\\livetest', identityKey: 'wt2:local:7f3c9a' },
      'identity:wt2:local:7f3c9a'
    ],
    [
      'a worktree on an SSH host with an identity',
      { id: 'repo-2::/home/me/app', identityKey: 'wt2:ssh%3Abox:41d2' },
      'identity:wt2:ssh%3Abox:41d2'
    ],
    ['a worktree without an identity', { id: 'repo-1::/work/repo' }, 'id:repo-1::/work/repo'],
    [
      'a folder project session',
      { id: 'repo-3::/work/notes::workspace:0b9f5c8e-2d1a-4c3b-9e7f-1a2b3c4d5e6f' },
      'id:repo-3::/work/notes::workspace:0b9f5c8e-2d1a-4c3b-9e7f-1a2b3c4d5e6f'
    ],
    [
      'a project-group folder, which keeps its key even with an identity',
      { id: 'folder:f-1', identityKey: 'wt2:local:9e1d' },
      'id:folder:f-1'
    ]
  ])('addresses %s as the host does', (_name, row, selector) => {
    const workspaceId = pluginWorkspaceId(row)
    expect(mapWorkspaceSelector(workspaceId)).toBe(selector)
    // The host's own workspace methods address the same workspace with this id.
    expect(pluginWorkspaceSelector(workspaceId)).toBe(selector)
  })

  it("names a folder key the way the runtime's folder lookup reads it", () => {
    expect(folderIdOfSelector(mapWorkspaceSelector('folder:f-1') ?? '')).toBe('f-1')
  })

  it.each([
    ['an empty id', ''],
    ['an identity without a key', 'identity:'],
    ['a folder key without an id', 'folder:'],
    ['a worktree key the host never gives', 'worktree:repo-1::/work/repo'],
    ['a bare repo id', 'repo-1'],
    ['an id without a repo', '::/work/repo'],
    ['an id without a path', 'repo-1::'],
    ['the floating workspace', 'global-floating-terminal'],
    ['a selector of another kind', 'path:/work/repo']
  ])('gives no selector for %s, so the map never guesses a workspace', (_name, workspaceId) => {
    expect(mapWorkspaceSelector(workspaceId)).toBeNull()
  })
})
