import { beforeEach, describe, expect, it, vi } from 'vitest'
import deCatalog from '@/i18n/locales/de.json'
import { i18n } from '@/i18n/i18n'
import { AGENT_PROFILE_SPAWN_ENV } from '../../../../../../shared/agent-profile/agent-profile-spawn-carrier'
import type { ClaudeAgentProfile } from '../../../../../../shared/agent-profile/agent-profile-types'

const K = AGENT_PROFILE_SPAWN_ENV

const hoisted = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  route: { plan: undefined as { route: string } | undefined },
  context: { resolvedLaunchPlatform: 'linux', isRemote: false, queuedShell: undefined } as {
    resolvedLaunchPlatform: string
    isRemote: boolean
    queuedShell: string | undefined
  },
  wsl: false,
  wslTab: false,
  webHost: false,
  refusals: [] as string[]
}))

vi.mock('@/store/index', () => ({ useAppStore: { getState: () => hoisted.store } }))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/diagnostics/telemetry/telemetry', () => ({}))
vi.mock('@/lib/agent-session/launch/routing/agent-launch-route-input', () => ({}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-host-agents', () => ({
  routeNewTabLaunch: () => hoisted.route,
  launchOnceHostAnswered: vi.fn()
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-execution-context', () => ({
  agentTabLaunchStore: (store: unknown) => store,
  resolveAgentLaunchExecutionContext: () => hoisted.context
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-tab-refusal', () => ({
  refuseAgentTabLaunch: (_args: unknown, message: string) => {
    hoisted.refusals.push(message)
    return { refused: { delivered: false }, recovery: message }
  },
  refuseUnavailableAgentTabLaunch: vi.fn()
}))
vi.mock('@/lib/agent-session/launch/failure/agent-launch-failure', () => ({
  agentLaunchCheckSettingsMessage: () => 'check settings',
  notifyAgentLaunchFailure: vi.fn()
}))
vi.mock('@/lib/workspace/creation/work-item/launch-work-item-direct-messages', () => ({
  invalidTerminalArgsMessage: () => null
}))
vi.mock('@/runtime/agent-launch-settings/use-host-agent-launch-preferences', () => ({
  readAgentLaunchPreferencesForWorktree: () => ({ agentLaunchChoices: undefined })
}))
vi.mock('@/runtime/web-session-tabs-sync/identity/web-runtime-session-environment', () => ({
  isWebRuntimeSessionActive: () => hoisted.webHost
}))
vi.mock('@/lib/workspace/ownership/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => null
}))
vi.mock('@/store/terminals/tabs/creation/terminal-workspace-routing', () => ({
  worktreeUsesWslPath: () => hoisted.wsl,
  getRemoteConnectionIdForWorktree: () => null
}))
// The decision itself is pinned against main's in agent-profile-local-runtime-parity.test.ts (#130).
vi.mock('@/lib/agent-session/launch/profile/agent-profile-tab-runtime', () => ({
  agentProfileTabRunsElsewhere: () => hoisted.wslTab
}))
vi.mock('@/lib/agent-session/launch/profile/agent-profile-root', () => ({
  readAgentProfileRoot: () => '/data'
}))
vi.mock('@/lib/agent-session/launch/pane/launch-agent-tab-order', () => ({
  persistAgentLaunchTabOrder: vi.fn()
}))
vi.mock('@/lib/agent-session/launch/prompt/agent-launch-prompt-delivery', () => ({
  seedNativeChatLaunchDraftForAgentTab: vi.fn()
}))
vi.mock('@/lib/agent-session/launch/prompt/launch-agent-tab-prompt-paste', () => ({
  pasteAgentLaunchPromptOnceReady: vi.fn(() => Promise.resolve({ delivered: true }))
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-web-host-tab', () => ({
  launchAgentInWebHostTab: vi.fn()
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-structured-route', () => ({
  launchStructuredAgentFromNewTab: vi.fn()
}))
vi.mock('@/lib/agent-session/launch/new-tab/launch-agent-new-tab-host-route', () => ({
  newTabPromptLaunchesThroughHost: (args: {
    promptDelivery: string
    pastesPrompt: boolean
    isRemote: boolean
  }) => args.promptDelivery === 'submit-after-ready' && args.pastesPrompt && !args.isRemote,
  launchNewTabPromptThroughHost: vi.fn()
}))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: vi.fn() }))

import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { startupNeedsWindowSpawn } from '@/store/terminals/tabs/creation/window-tab-start-request'
import type { LaunchAgentInNewTabArgs } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-args'

/** The route is stubbed, so a start needs no launch plan; the args type demands one. */
function launch(args: Partial<LaunchAgentInNewTabArgs>) {
  return launchAgentInNewTabWithOutcome(args as LaunchAgentInNewTabArgs)
}

const profile: ClaudeAgentProfile = {
  id: 'p1',
  name: 'Review',
  enabledPlugins: ['a@m'],
  mcpServers: { s: { command: 'x' } },
  model: 'opus'
}

type PendingStartup = {
  command: string
  env?: Record<string, string>
  launchConfig: { agentArgs?: string | null; agentEnv?: Record<string, string> }
  agentProfileId?: string
  [key: string]: unknown
}

function freshStore() {
  return {
    settings: {
      agentCmdOverrides: {},
      agentDefaultArgs: {},
      agentDefaultEnv: { claude: { CLAUDE_FLAG: '1' } },
      agentProfiles: [profile]
    },
    createTab: vi.fn(() => ({ id: 'tab-1' })),
    setActiveTabType: vi.fn()
  }
}

function pendingStartup(store: ReturnType<typeof freshStore>): PendingStartup {
  const options = (store.createTab.mock.calls[0] as unknown[] | undefined)?.[3] as
    | { pendingStartup: PendingStartup }
    | undefined
  if (!options) {
    throw new Error('no tab was created')
  }
  return options.pendingStartup
}

let store: ReturnType<typeof freshStore>

beforeEach(() => {
  store = freshStore()
  hoisted.store = store
  hoisted.route = { plan: undefined }
  hoisted.context = { resolvedLaunchPlatform: 'linux', isRemote: false, queuedShell: undefined }
  hoisted.wsl = false
  hoisted.wslTab = false
  hoisted.webHost = false
  hoisted.refusals = []
})

describe('profile start through launchAgentInNewTab', () => {
  it('carries the profile in the spawn env and its argv in front of the launch args', () => {
    launch({
      agent: 'claude',
      worktreeId: 'wt-1',
      agentArgs: '--model sonnet',
      agentProfileId: 'p1'
    })
    const startup = pendingStartup(store)
    expect(startup.env?.[K]).toBe('p1')
    // The startup plan's own env still rides along.
    expect(startup.env?.CLAUDE_FLAG).toBe('1')
    expect(startup).not.toHaveProperty('agentProfileId')
    const profileArgs =
      '--settings /data/agent-profiles/p1/settings.json --mcp-config /data/agent-profiles/p1/mcp.json --strict-mcp-config --model opus'
    expect(startup.launchConfig.agentArgs).toBe(`${profileArgs} --model sonnet`)
    expect(startup.command.indexOf('--settings')).toBeGreaterThan(-1)
    expect(startup.command.indexOf('--settings')).toBeLessThan(startup.command.indexOf('sonnet'))
    // A resume after an app restart replays launchConfig; the marker must not start a profile there.
    expect(startup.launchConfig.agentEnv ?? {}).not.toHaveProperty(K)
    // The marker is read only by the window's pty:spawn, so this start must stay a window spawn.
    expect(startupNeedsWindowSpawn(startup as never)).toBe(true)
  })

  it("starts a profile with a permission mode without Orca's skip-permissions (#84)", () => {
    const planOnly: ClaudeAgentProfile = { id: 'plan', name: 'Plan only', permissionMode: 'plan' }
    const commandFor = (agentProfileId?: string) => {
      const next = freshStore()
      Object.assign(next.settings, {
        agentPermissionDefault: 'full-access',
        agentProfiles: [profile, planOnly]
      })
      hoisted.store = next
      // A menu start passes no args, so the permission from Settings applies.
      launch({ agent: 'claude', worktreeId: 'wt-1', ...(agentProfileId ? { agentProfileId } : {}) })
      return pendingStartup(next).command
    }
    expect(commandFor()).toContain('--dangerously-skip-permissions')
    expect(commandFor('p1')).toContain('--dangerously-skip-permissions')
    const plan = commandFor('plan')
    expect(plan).toMatch(/--permission-mode'? '?plan/)
    expect(plan).not.toContain('--dangerously-skip-permissions')
  })

  it('leaves a start without a profile free of the marker', () => {
    launch({ agent: 'claude', worktreeId: 'wt-1' })
    const startup = pendingStartup(store)
    expect(startup.env ?? {}).not.toHaveProperty(K)
    expect(startup.launchConfig.agentArgs ?? '').not.toContain('--settings')
  })

  it.each([
    ['a chat', () => (hoisted.route = { plan: { route: 'structured-native-chat' } }), {}],
    [
      'a prompt that waits for the agent',
      () => undefined,
      { prompt: 'go', promptDelivery: 'submit-after-ready' as const }
    ],
    ['a remote host', () => (hoisted.context = { ...hoisted.context, isRemote: true }), {}],
    ['a WSL workspace', () => (hoisted.wsl = true), {}],
    ['a Windows path whose new tab runs in WSL (#130)', () => (hoisted.wslTab = true), {}],
    ['a web-hosted workspace', () => (hoisted.webHost = true), {}]
  ])('refuses %s instead of starting without the profile', (_name, arrange, extra) => {
    arrange()
    launch({
      agent: 'claude',
      worktreeId: 'wt-1',
      agentProfileId: 'p1',
      ...extra
    })
    expect(store.createTab).not.toHaveBeenCalled()
    expect(hoisted.refusals).toHaveLength(1)
  })

  it('refuses a profile for an agent other than Claude', () => {
    launch({ agent: 'codex', worktreeId: 'wt-1', agentProfileId: 'p1' })
    expect(store.createTab).not.toHaveBeenCalled()
    expect(hoisted.refusals).toHaveLength(1)
  })

  it('words the refusal in the UI language (#104)', async () => {
    i18n.addResourceBundle('de', 'translation', deCatalog, true, true)
    await i18n.changeLanguage('de')
    try {
      launch({ agent: 'codex', worktreeId: 'wt-1', agentProfileId: 'p1' })
      launch({
        agent: 'claude',
        worktreeId: 'wt-1',
        agentProfileId: 'p1',
        prompt: 'go',
        promptDelivery: 'submit-after-ready'
      })
      hoisted.wsl = true
      launch({ agent: 'claude', worktreeId: 'wt-1', agentProfileId: 'p1' })
      expect(hoisted.refusals).toEqual([
        'Agent-Profile gelten nur für Claude.',
        'Agent-Profile können nicht mit einem Prompt starten, der auf den Agenten wartet.',
        'Agent-Profile starten nur auf diesem Computer, nicht auf einem Remote-Host, in WSL oder im Web-Client.'
      ])
    } finally {
      await i18n.changeLanguage('en')
      i18n.removeResourceBundle('de', 'translation')
    }
  })
})
