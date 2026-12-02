import { describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { WorktreeStartupLaunch } from '../../../../shared/worktree/creation/launch-types'
import type { Worktree } from '../../../../shared/worktree/types'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import { createRuntimeFolderWorktree } from '../creation/runtime-folder-worktree-create'
import {
  startRuntimeLocalWorktreeTerminals,
  type RuntimeLocalWorktreeTerminalPorts
} from './runtime-local-worktree-terminal-startup'

// Fork (#116): an automation run with a profile and a new workspace per run hands its pre-minted
// pane to createManagedWorktree as `startupPaneKey`; the agent terminal must start in exactly that
// pane on both create paths (git worktree, folder workspace), or the profile chip never finds the run.

const tabId = '2b8f7d4e-1c3a-4f5b-9e6d-7a8b9c0d1e2f'
const leafId = '6f1c1f9e-6a0e-4d6b-9a57-0c6c3f4f2b11'
const paneKey = `${tabId}:${leafId}`
const startup: WorktreeStartupLaunch = { command: 'claude', env: {} }
const repo: Repo = {
  id: 'repo-1',
  path: '/work/repo',
  displayName: 'Repo',
  badgeColor: '#000000',
  addedAt: 0,
  connectionId: null
}

function ports() {
  const createTerminal = vi.fn<RuntimeLocalWorktreeTerminalPorts['createTerminal']>(
    async (selector) => ({ handle: 'h-agent', worktreeId: selector, title: null })
  )
  const terminals: RuntimeLocalWorktreeTerminalPorts = {
    canSpawn: true,
    createTerminal,
    pasteDraft: () => {},
    sendFollowup: () => {},
    provision: async () => ({ setupSpawned: false, setupTerminalHandle: null }),
    activate: () => {}
  }
  return { terminals, createTerminal }
}

/** Options of the agent terminal (the call that carries the startup command). */
function agentTerminalOptions(createTerminal: ReturnType<typeof ports>['createTerminal']) {
  const agent = createTerminal.mock.calls.filter(([, options]) => options.command === 'claude')
  expect(agent).toHaveLength(1)
  return agent[0][1]
}

async function startLocal(startupPaneKey?: string) {
  const { terminals, createTerminal } = ports()
  await startRuntimeLocalWorktreeTerminals({
    request: { activate: false, ...(startupPaneKey ? { startupPaneKey } : {}) },
    repo,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the agent start reads only the worktree's id and path.
    worktree: { id: 'wt-1', path: '/work/wt-1' } as Worktree,
    startup,
    createdWithAgent: 'claude',
    ports: terminals
  })
  return agentTerminalOptions(createTerminal)
}

async function createFolder(startupPaneKey?: string) {
  const { terminals, createTerminal } = ports()
  await createRuntimeFolderWorktree({
    request: {
      repoSelector: 'id:repo-1',
      name: 'auto-run',
      activate: false,
      ...(startupPaneKey ? { startupPaneKey } : {})
    },
    repo,
    startup,
    createdWithAgent: 'claude',
    deps: {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a folder create without setup deps reads only settings and writes the workspace meta.
      store: {
        getSettings: () => ({ workspaceDir: '/work', nestWorkspaces: false }),
        setWorktreeMeta: (_target: unknown, meta: unknown) => meta
      } as unknown as RuntimeStore,
      terminals,
      invalidateResolvedWorktrees: () => {},
      notifyWorktreesChanged: () => {},
      emitCreated: () => {},
      activate: () => {}
    }
  })
  return agentTerminalOptions(createTerminal)
}

describe.each([
  ['git worktree', startLocal],
  ['folder workspace', createFolder]
] as const)('new workspace per run with a caller-minted pane (%s)', (_path, start) => {
  it('starts the agent terminal in exactly that pane', async () => {
    expect(await start(paneKey)).toMatchObject({ tabId, leafId })
  })

  it('leaves the pane to the runtime when the caller names none', async () => {
    const options = await start()

    expect(options).not.toHaveProperty('tabId')
    expect(options).not.toHaveProperty('leafId')
  })
})
