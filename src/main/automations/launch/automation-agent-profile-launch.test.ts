import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import {
  readProfilePaneBindings,
  readProfileRuns
} from '../../claude-usage/loadout/profile-run-registry'
import type { AgentLaunchRuntime } from '../../../shared/agent-launch/startup/agent-launch-runtime'
import { AutomationRunLaunchError } from './automation-launch'
import {
  automationProfilePaneKey,
  prepareAutomationAgentProfile
} from './automation-agent-profile-launch'

vi.mock('../../claude/configuration/claude-sideload-policy', () => ({
  isClaudeSideloadingRefused: () => Promise.resolve(false)
}))

let root: string | null = null
afterEach(async () => {
  if (root) {
    await rm(root, { recursive: true, force: true })
    root = null
  }
})

const settings = {
  agentProfiles: [
    { id: 'worker', name: 'Worker', mcpServers: { s: { command: 'x' } } },
    { id: 'acc', name: 'Account', accountId: 'acct' }
  ]
}
const localRepo = { path: '/work/repo', connectionId: null, executionHostId: undefined }
const onThisComputer = (): AgentLaunchRuntime => ({
  platform: process.platform,
  pty: { shellOverride: undefined, terminalWindowsWslDistro: null }
})

describe('prepareAutomationAgentProfile', () => {
  it('writes the profile files and names them for the startup plan', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-automation-profile-'))
    const request = await prepareAutomationAgentProfile({
      automation: { agentId: 'claude', agentProfileId: 'worker' },
      repo: localRepo,
      cwd: '/work/repo',
      settings,
      userDataDir: root,
      launchRuntime: onThisComputer
    })
    expect(request).toEqual({ id: 'worker', rootDir: root, profile: settings.agentProfiles[0] })
    const mcp = await readFile(join(root, 'agent-profiles', 'worker', 'mcp.json'), 'utf8')
    expect(JSON.parse(mcp)).toEqual({ mcpServers: { s: { command: 'x' } } })
  })

  it('records the run on the pane the run starts in, so its header names the profile', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-automation-profile-'))
    const paneKey = automationProfilePaneKey({ agentProfileId: 'worker' })!
    await prepareAutomationAgentProfile({
      automation: { agentId: 'claude', agentProfileId: 'worker' },
      repo: localRepo,
      cwd: '/work/repo',
      settings,
      userDataDir: root,
      launchRuntime: onThisComputer,
      paneKey
    })
    const [run] = await readProfileRuns(root)
    expect(run).toMatchObject({ profileId: 'worker', paneKey })
    await expect(readProfilePaneBindings(root)).resolves.toEqual({
      [paneKey]: expect.objectContaining({ profileId: 'worker', profileName: 'Worker' })
    })
  })

  it('resolves a read-only central profile and hands it to the startup plan', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-automation-profile-'))
    const centralDir = join(root, 'central')
    await mkdir(centralDir)
    await writeFile(
      join(centralDir, 'team.json'),
      JSON.stringify({ id: 'team', name: 'Team', mcpServers: { t: { command: 'y' } } })
    )
    const request = await prepareAutomationAgentProfile({
      automation: { agentId: 'claude', agentProfileId: 'team' },
      repo: localRepo,
      cwd: '/work/repo',
      settings: { agentProfiles: [], agentProfileCentralDir: centralDir },
      userDataDir: root,
      launchRuntime: onThisComputer
    })
    expect(request).toMatchObject({ id: 'team', rootDir: root, profile: { id: 'team' } })
    const mcp = await readFile(join(root, 'agent-profiles', 'team', 'mcp.json'), 'utf8')
    expect(JSON.parse(mcp)).toEqual({ mcpServers: { t: { command: 'y' } } })
  })

  it('refuses a run whose terminal runs in WSL before any profile file or run is written (#129)', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-automation-profile-'))
    const refusal = await prepareAutomationAgentProfile({
      automation: { agentId: 'claude', agentProfileId: 'worker' },
      repo: localRepo,
      cwd: '/work/repo',
      settings,
      userDataDir: root,
      paneKey: automationProfilePaneKey({ agentProfileId: 'worker' })!,
      launchRuntime: () => ({
        platform: 'linux',
        pty: { shellOverride: 'wsl.exe', terminalWindowsWslDistro: 'Ubuntu' }
      })
    }).then(
      () => null,
      (error: unknown) => error
    )
    expect(refusal).toBeInstanceOf(AutomationRunLaunchError)
    // The run record stays English (#104).
    expect(refusal).toHaveProperty('message', expect.stringContaining('not on a remote host, WSL'))
    await expect(readdir(root)).resolves.toEqual([])
  })

  it('starts nothing special without a saved profile', async () => {
    await expect(
      prepareAutomationAgentProfile({
        automation: { agentId: 'claude' },
        repo: localRepo,
        cwd: '/work/repo',
        settings,
        userDataDir: '/nowhere',
        launchRuntime: onThisComputer
      })
    ).resolves.toBeUndefined()
  })

  it('mints a fresh pane for a run with a profile, none without', () => {
    const first = automationProfilePaneKey({ agentProfileId: 'worker' })
    const second = automationProfilePaneKey({ agentProfileId: 'worker' })
    expect(parsePaneKey(first!)).not.toBeNull()
    expect(second).not.toBe(first)
    expect(automationProfilePaneKey({})).toBeUndefined()
  })

  it.each([
    [
      'another agent',
      { agentId: 'codex' as const, agentProfileId: 'worker' },
      localRepo,
      '/work/repo',
      'only apply to Claude'
    ],
    [
      'a remote repo',
      { agentId: 'claude' as const, agentProfileId: 'worker' },
      { ...localRepo, connectionId: 'ssh-1' },
      '/work/repo',
      'not on a remote host'
    ],
    [
      'a WSL folder',
      { agentId: 'claude' as const, agentProfileId: 'worker' },
      localRepo,
      '\\\\wsl$\\Ubuntu\\home\\me\\repo',
      'not on a remote host'
    ],
    [
      'a profile with a Claude account',
      { agentId: 'claude' as const, agentProfileId: 'acc' },
      localRepo,
      '/work/repo',
      'Claude account'
    ],
    [
      'a profile that is gone',
      { agentId: 'claude' as const, agentProfileId: 'missing' },
      localRepo,
      '/work/repo',
      'no longer exists'
    ]
  ])('refuses the run, with the reason, for %s', async (_name, automation, repo, cwd, reason) => {
    const refusal = await prepareAutomationAgentProfile({
      automation,
      repo,
      cwd,
      settings,
      userDataDir: '/nowhere',
      launchRuntime: onThisComputer
    }).then(
      () => null,
      (error: unknown) => error
    )
    expect(refusal).toBeInstanceOf(AutomationRunLaunchError)
    expect(refusal).toHaveProperty('message', expect.stringContaining('Agent profile not applied'))
    expect(refusal).toHaveProperty('message', expect.stringContaining(reason))
  })
})
