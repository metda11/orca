import { describe, expect, it } from 'vitest'
import type { AgentProfileSaveRequest } from '../../shared/agent-profile/editor/agent-profile-editor-types'
import { readableWorkspaceFolders, refuseForeignMcpFolders } from './editor-save-request'

const LOCAL = 'C:\\work\\repo'
const workspaces = [
  { path: LOCAL, hostId: null },
  { path: '/remote/repo', hostId: 'ssh:box' },
  { path: '\\\\wsl.localhost\\Ubuntu\\home\\me\\repo', hostId: 'local' }
]

const request = (sources: AgentProfileSaveRequest['fields']['mcpServerSources']) => ({
  mode: 'create' as const,
  id: 'p',
  fields: { name: 'P', enabledPlugins: null, mcpServerNames: ['x'], mcpServerSources: sources }
})

describe('readableWorkspaceFolders', () => {
  it('keeps only workspaces whose folder this machine reads, as the weights do', () => {
    expect([...readableWorkspaceFolders(workspaces)]).toEqual([LOCAL])
  })
})

describe('refuseForeignMcpFolders', () => {
  const list = async () => workspaces

  it('lets a save through whose sources read only open local workspaces, or none at all', async () => {
    expect(
      await refuseForeignMcpFolders(
        request({
          x: { kind: 'workspace', cwd: LOCAL, name: 'x' },
          y: { kind: 'plugin', cwd: null, pluginId: 'p@m', server: 'y' }
        }),
        list
      )
    ).toBeNull()
    let listed = 0
    const counting = async () => {
      listed += 1
      return workspaces
    }
    expect(await refuseForeignMcpFolders(request(undefined), counting)).toBeNull()
    expect(listed).toBe(0)
  })

  it('refuses a folder that is no open workspace on this machine', async () => {
    for (const cwd of ['C:\\Users\\me', '/remote/repo']) {
      expect(
        await refuseForeignMcpFolders(request({ x: { kind: 'workspace', cwd, name: 'x' } }), list)
      ).toEqual({ ok: false, reason: 'unknown_mcp_server' })
    }
    const failing = async () => {
      throw new Error('host gone')
    }
    expect(
      await refuseForeignMcpFolders(
        request({ x: { kind: 'plugin', cwd: LOCAL, pluginId: 'p@m', server: 'x' } }),
        failing
      )
    ).toEqual({ ok: false, reason: 'unknown_mcp_server' })
  })
})
