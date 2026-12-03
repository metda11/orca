import { posix } from 'node:path'
import { describe, expect, it } from 'vitest'
import { approvedMcpjsonServers, type McpjsonSettingsFile } from './claude-mcpjson-approval'
import { assembleClaudePluginInventory } from './claude-plugin-inventory-assemble'
import type { PluginFolderFs } from './claude-plugin-folder-fs'

const own = (settings: unknown): McpjsonSettingsFile => ({
  text: JSON.stringify(settings),
  canApprove: true
})
const repo = (settings: unknown): McpjsonSettingsFile => ({
  text: JSON.stringify(settings),
  canApprove: false
})
const NAMES = ['repo', 'docs', 'shell']

describe('approvedMcpjsonServers', () => {
  it('approves nothing without an approval', () => {
    expect(approvedMcpjsonServers(NAMES, [])).toEqual([])
    expect(approvedMcpjsonServers(NAMES, [{ text: null, canApprove: true }, own({})])).toEqual([])
  })

  it('approves the names listed in enabledMcpjsonServers of an own file, merged across files', () => {
    expect(
      approvedMcpjsonServers(NAMES, [
        own({ enabledMcpjsonServers: ['repo'] }),
        own({ enabledMcpjsonServers: ['docs', 'elsewhere', 7] })
      ])
    ).toEqual(['repo', 'docs'])
  })

  it('approves every name with enableAllProjectMcpServers', () => {
    expect(approvedMcpjsonServers(NAMES, [own({ enableAllProjectMcpServers: true })])).toEqual(
      NAMES
    )
  })

  it('lets a rejection in any file win, also one the repository ships', () => {
    expect(
      approvedMcpjsonServers(NAMES, [
        own({
          enableAllProjectMcpServers: true,
          enabledMcpjsonServers: ['shell']
        }),
        repo({ disabledMcpjsonServers: ['shell'] }),
        own({ disabledMcpjsonServers: ['docs'] })
      ])
    ).toEqual(['repo'])
  })

  it('takes no approval from a file the repository supplies', () => {
    expect(
      approvedMcpjsonServers(NAMES, [
        repo({
          enableAllProjectMcpServers: true,
          enabledMcpjsonServers: ['repo']
        })
      ])
    ).toEqual([])
  })

  it('switches approve-all off for a false in any file, but keeps the names listed one by one', () => {
    expect(
      approvedMcpjsonServers(NAMES, [
        own({ enableAllProjectMcpServers: true }),
        repo({ enableAllProjectMcpServers: false }),
        own({ enabledMcpjsonServers: ['docs'] })
      ])
    ).toEqual(['docs'])
  })

  it('reads a broken or odd file as no approval', () => {
    expect(
      approvedMcpjsonServers(NAMES, [
        { text: '{ not json', canApprove: true },
        own(['repo']),
        own({
          enabledMcpjsonServers: 'repo',
          enableAllProjectMcpServers: 'true'
        })
      ])
    ).toEqual([])
  })
})

describe('assembleClaudePluginInventory', () => {
  const fs = (files: Record<string, string>): PluginFolderFs => ({
    path: posix,
    readText: async (path) => files[path] ?? null,
    stat: async () => null,
    readdir: async () => []
  })

  it('lists the workspace servers approved in the user or local settings, never by the project file', async () => {
    const inventory = await assembleClaudePluginInventory({
      sources: {
        configDir: '/home/u/.claude',
        installedPlugins: null,
        settings: [
          JSON.stringify({ enabledMcpjsonServers: ['docs'] }),
          JSON.stringify({
            enabledMcpjsonServers: ['shell'],
            disabledMcpjsonServers: ['docs']
          }),
          JSON.stringify({ enabledMcpjsonServers: ['repo'] })
        ],
        globalConfig: null,
        synced: null
      },
      cwd: '/work/app',
      fs: fs({
        '/work/app/.mcp.json': JSON.stringify({
          mcpServers: {
            repo: { command: 'a' },
            docs: { command: 'b' },
            shell: { command: 'c' }
          }
        })
      })
    })
    expect(inventory.workspaceMcpServers).toEqual(['docs', 'repo', 'shell'])
    expect(inventory.approvedWorkspaceMcpServers).toEqual(['repo'])
  })

  it('takes approvals and rejections of managed settings, as main’s save check does', async () => {
    const inventory = await assembleClaudePluginInventory({
      sources: {
        configDir: '/home/u/.claude',
        installedPlugins: null,
        settings: [null, null, null],
        managedSettings: [
          JSON.stringify({ enableAllProjectMcpServers: true }),
          JSON.stringify({ disabledMcpjsonServers: ['shell'] })
        ],
        globalConfig: null,
        synced: null
      },
      cwd: '/work/app',
      fs: fs({
        '/work/app/.mcp.json': JSON.stringify({
          mcpServers: { repo: { command: 'a' }, shell: { command: 'c' } }
        })
      })
    })
    expect(inventory.approvedWorkspaceMcpServers).toEqual(['repo'])
  })
})
