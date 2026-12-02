import { beforeEach, describe, expect, it, vi } from 'vitest'

// A start from the profile map asks the window for 'focus-in-workspace' (main:
// agent-profile-map-start.ts). This pins the upstream rule it relies on, so a sync that changes
// it shows up here: the tab is selected only while the window still shows its workspace.
const h = vi.hoisted(() => ({
  state: {
    activeWorktreeId: 'wt-a' as string | null,
    setActiveTabType: vi.fn(),
    setActiveTab: vi.fn(),
    revealWorktreeInSidebar: vi.fn()
  },
  revealWorkspace: vi.fn(),
  focusTab: vi.fn()
}))

vi.mock('@/store/index', () => ({ useAppStore: { getState: () => h.state } }))
vi.mock('@/lib/workspace/activation/workspace-surface-reveal', () => ({
  revealWorkspaceSurface: h.revealWorkspace
}))
vi.mock('@/hooks/ipc-events/terminal/terminal-command-state', () => ({
  focusTerminalInitiatedTab: h.focusTab
}))

import { presentAgentLaunchTab } from '@/lib/agent-session/launch/pane/agent-launch-tab-presentation'

describe("the map start's tab presentation ('focus-in-workspace')", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('selects and focuses the new tab while the window shows its workspace', () => {
    h.state.activeWorktreeId = 'wt-a'
    presentAgentLaunchTab('focus-in-workspace', 'wt-a', 'tab-1', 'leaf-1')

    expect(h.state.setActiveTabType).toHaveBeenCalledWith('terminal', 'wt-a')
    expect(h.state.setActiveTab).toHaveBeenCalledWith('tab-1')
    expect(h.focusTab).toHaveBeenCalledWith('tab-1', 'leaf-1', 'wt-a')
    expect(h.revealWorkspace).not.toHaveBeenCalled()
  })

  it('leaves a person who switched workspace during the start where they are', () => {
    h.state.activeWorktreeId = 'wt-b'
    presentAgentLaunchTab('focus-in-workspace', 'wt-a', 'tab-1', 'leaf-1')

    expect(h.revealWorkspace).not.toHaveBeenCalled()
    expect(h.state.setActiveTab).not.toHaveBeenCalled()
    expect(h.focusTab).not.toHaveBeenCalled()
    expect(h.state.revealWorktreeInSidebar).not.toHaveBeenCalled()
  })
})
