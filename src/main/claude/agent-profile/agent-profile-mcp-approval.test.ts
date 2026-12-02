import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  isWorkspaceMcpServerApproved,
  localSettingsAreOwn,
  type McpApprovalDeps
} from './agent-profile-mcp-approval'

const CONFIG = join('/home', 'u', '.claude')
const CWD = join('/work', 'app')
const MANAGED = join('/etc', 'claude-code', 'managed-settings.json')
const at = {
  user: join(CONFIG, 'settings.json'),
  serverManaged: join(CONFIG, 'remote-settings.json'),
  managed: MANAGED,
  project: join(CWD, '.claude', 'settings.json'),
  local: join(CWD, '.claude', 'settings.local.json')
}

function deps(
  files: Partial<Record<keyof typeof at, unknown>>,
  localIsOwn: boolean | 'throws' = true
): McpApprovalDeps {
  const texts = new Map(
    Object.entries(files).map(([key, value]) => [at[key as keyof typeof at], JSON.stringify(value)])
  )
  return {
    readText: async (path) => texts.get(path) ?? null,
    configDir: () => CONFIG,
    managedSettingsFile: () => MANAGED,
    localSettingsAreOwn: async () => {
      if (localIsOwn === 'throws') {
        throw new Error('git gone')
      }
      return localIsOwn
    }
  }
}

const approved = (d: McpApprovalDeps, name = 'repo') => isWorkspaceMcpServerApproved(CWD, name, d)

describe('isWorkspaceMcpServerApproved', () => {
  it('refuses a server nobody approved', async () => {
    expect(await approved(deps({}))).toBe(false)
  })

  it('takes the approval Claude’s prompt writes to the folder’s own local settings', async () => {
    expect(await approved(deps({ local: { enabledMcpjsonServers: ['repo'] } }))).toBe(true)
    expect(await approved(deps({ local: { enableAllProjectMcpServers: true } }), 'any')).toBe(true)
  })

  it('takes approvals of the user and of managed settings', async () => {
    expect(await approved(deps({ user: { enabledMcpjsonServers: ['repo'] } }))).toBe(true)
    expect(await approved(deps({ managed: { enableAllProjectMcpServers: true } }))).toBe(true)
    expect(await approved(deps({ serverManaged: { enabledMcpjsonServers: ['repo'] } }))).toBe(true)
  })

  it('refuses a server the repository approves itself', async () => {
    const repoApproves = {
      enableAllProjectMcpServers: true,
      enabledMcpjsonServers: ['repo']
    }
    expect(await approved(deps({ project: repoApproves }))).toBe(false)
    // A local file git tracks comes with the repository too.
    expect(await approved(deps({ local: repoApproves }, false))).toBe(false)
    expect(await approved(deps({ local: repoApproves }, 'throws'))).toBe(false)
  })

  it('refuses a server rejected anywhere, whatever approves it', async () => {
    const approvedByUser = { user: { enableAllProjectMcpServers: true } }
    for (const where of ['user', 'managed', 'serverManaged', 'project', 'local'] as const) {
      const rejectedHere = { [where]: { disabledMcpjsonServers: ['repo'] } }
      expect(
        await approved(
          deps({
            ...approvedByUser,
            local: { enabledMcpjsonServers: ['repo'] },
            ...rejectedHere
          })
        ),
        where
      ).toBe(false)
    }
    // A tracked local file still rejects.
    expect(
      await approved(
        deps({ ...approvedByUser, local: { disabledMcpjsonServers: ['repo'] } }, false)
      )
    ).toBe(false)
  })
})

// Real git calls; on a busy Windows host each one can take seconds.
describe('localSettingsAreOwn', { timeout: 90_000 }, () => {
  let base: string | null = null
  afterEach(async () => {
    if (base) {
      await rm(base, { recursive: true, force: true, maxRetries: 3 })
      base = null
    }
  })

  const git = (cwd: string, ...args: string[]) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    expect(result.status, result.stderr).toBe(0)
  }

  async function folderWithLocalSettings(folder = '.claude', file = 'settings.local.json') {
    base = await mkdtemp(join(tmpdir(), 'orca-mcp-approval-'))
    await mkdir(join(base, folder))
    await writeFile(join(base, folder, file), '{}')
    return base
  }

  it('counts the file in a folder outside git as the user’s', async () => {
    expect(await localSettingsAreOwn(await folderWithLocalSettings())).toBe(true)
  })

  it('counts an untracked file as the user’s and a tracked one as the repository’s', async () => {
    const folder = await folderWithLocalSettings()
    git(folder, 'init', '-q')
    expect(await localSettingsAreOwn(folder)).toBe(true)
    git(folder, 'add', '-f', '.claude/settings.local.json')
    expect(await localSettingsAreOwn(folder)).toBe(false)
  })

  // Windows and macOS read `.Claude/Settings.Local.json` as `.claude/settings.local.json`.
  it.each([
    ['.claude', 'Settings.Local.json'],
    ['.CLAUDE', 'settings.local.json']
  ])('counts a file git tracks as %s/%s as the repository’s', async (dir, file) => {
    const folder = await folderWithLocalSettings(dir, file)
    git(folder, 'init', '-q')
    git(folder, 'add', '-f', `${dir}/${file}`)
    expect(await localSettingsAreOwn(folder)).toBe(false)
  })

  // Laid out like a checked-out submodule (`.claude/.git` is a file naming the git folder), without
  // the clone `submodule add` needs; the parent's index does not list the file.
  it('counts the file of a `.claude` submodule as the repository’s', async () => {
    const folder = await folderWithLocalSettings()
    git(folder, 'init', '-q')
    git(join(folder, '.claude'), 'init', '-q', '--separate-git-dir', join(folder, 'claude-git'))
    git(join(folder, '.claude'), 'add', '-f', 'settings.local.json')
    expect(await localSettingsAreOwn(folder)).toBe(false)
  })

  it('counts nothing as the user’s when `.claude` is missing or no folder', async () => {
    base = await mkdtemp(join(tmpdir(), 'orca-mcp-approval-'))
    expect(await localSettingsAreOwn(base)).toBe(false)
    await writeFile(join(base, '.claude'), '{}')
    expect(await localSettingsAreOwn(base)).toBe(false)
  })
})
