import { describe, expect, it, vi } from 'vitest'
import { OrcaRuntimeWithTerminalCreateDeduplication } from './terminal-create-deduplication'

// Fork (#116): an automation run with a profile names its pane before the spawn, and the agent
// terminal must start in exactly that pane, or the profile chip never finds the run.

const tabId = '2b8f7d4e-1c3a-4f5b-9e6d-7a8b9c0d1e2f'
const leafId = '6f1c1f9e-6a0e-4d6b-9a57-0c6c3f4f2b11'

async function createOptionsFor(opts: { paneKey?: string }) {
  const createTerminal = vi.fn(async () => ({ handle: 'h-1' }))
  const runtime = { store: { getRepos: () => [] }, createTerminal }
  await OrcaRuntimeWithTerminalCreateDeduplication.prototype.launchAgentTerminal.call(
    runtime as never,
    'id:wt-1',
    { agent: 'claude', prompt: '', ...opts },
    {
      worktree: { id: 'wt-1', repoId: 'repo-1', path: '/work' } as never,
      repo: { id: 'repo-1', path: '/work', connectionId: null } as never
    }
  )
  expect(createTerminal).toHaveBeenCalledTimes(1)
  return (createTerminal.mock.calls[0] as unknown as [string, Record<string, unknown>])[1]
}

describe('launchAgentTerminal with a caller-minted pane', () => {
  it('starts the agent in that pane and refuses to attach to a live one', async () => {
    const options = await createOptionsFor({ paneKey: `${tabId}:${leafId}` })

    expect(options).toMatchObject({ tabId, leafId, requireFreshPane: true })
  })

  it('leaves the pane to the runtime when the caller names none', async () => {
    const options = await createOptionsFor({})

    expect(options).not.toHaveProperty('tabId')
    expect(options).not.toHaveProperty('leafId')
    expect(options).not.toHaveProperty('requireFreshPane')
  })
})
