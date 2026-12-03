// Orca stops the worker after five idle minutes and starts a new one on the next request (#156).
// An open map still holds the old worker's fingerprint, so the new worker must recognise it from
// the plugin storage alone; each worker here is a freshly loaded module on its own mock host, with
// only the storage carried over.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockHost, mountWorker, type TestWorker } from 'orca/testing'
import type { JsonValue } from 'orca/host'

// The worker reaches main through the runtime socket, not the host: stand in for main here.
const callRuntime = vi.hoisted(() => vi.fn())
vi.mock('../../../src/cli/agent-profile-editor-client/runtime-rpc', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  callRuntime
}))

const REPO = { id: 'identity:wt2:local:/work/repo', name: 'repo', path: '/work/repo' }
const OTHER = { id: 'identity:wt2:local:/work/other', name: 'other', path: '/work/other' }
const DIGEST = 'a'.repeat(64)
// What the person approved: the manifest's capabilities (the mock host does not find the manifest).
const CAPABILITIES = (
  JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8')) as {
    capabilities: { kind: string }[]
  }
).capabilities.map(({ kind }) => kind)

let workers: TestWorker[] = []

afterEach(async () => {
  await Promise.all(workers.map((worker) => worker.deactivate()))
  workers = []
  callRuntime.mockReset()
})

/** A newly started worker: a fresh module, so nothing it held in memory before survives. */
async function startWorker(
  storage: Record<string, JsonValue>,
  focused: { id: string } = REPO
): Promise<TestWorker> {
  vi.resetModules()
  const module = await import('../src/worker')
  const row = (workspace: typeof REPO) => ({
    ...workspace,
    kind: 'worktree',
    branch: 'main',
    hostId: 'local'
  })
  const worker = await mountWorker(module, {
    host: mockHost({
      capabilities: CAPABILITIES,
      storage,
      results: {
        'workspace.readContext': {
          workspaceId: focused.id,
          branch: 'main',
          displayName: 'repo',
          terminals: []
        },
        'workspace.list': { workspaces: [row(REPO), row(OTHER)], truncated: false }
      }
    })
  })
  workers.push(worker)
  return worker
}

function answerLikeMain(): void {
  callRuntime.mockImplementation(async (method: string) => {
    if (method === 'claudePlugins.profileEditorCatalog') {
      return { entries: [], takenIds: [] }
    }
    if (method === 'claudePlugins.profileStart') {
      return { ok: true }
    }
    throw new Error(`not needed here: ${method}`)
  })
}

/** Draws the map in a first worker and returns its fingerprint and the storage it leaves behind. */
async function drawMap(): Promise<{ fingerprint: string; storage: Record<string, JsonValue> }> {
  const first = await startWorker({})
  const answer = (await first.request('universe.read')) as {
    ok: boolean
    view: { workspace: { fingerprint: string | null } }
  }
  expect(answer.ok).toBe(true)
  const { fingerprint } = answer.view.workspace
  expect(fingerprint).toEqual(expect.any(String))
  expect(JSON.stringify(answer)).not.toContain(REPO.id)
  return {
    fingerprint: fingerprint as string,
    storage: first.host.data().storage as Record<string, JsonValue>
  }
}

describe('worker restart', () => {
  it('starts from the open map in the same workspace after the worker was restarted', async () => {
    answerLikeMain()
    const { fingerprint, storage } = await drawMap()
    const second = await startWorker(storage)
    const answer = await second.request('universe.start', {
      profileId: 'p',
      expectedDigest: DIGEST,
      fingerprint
    })
    expect(answer).toEqual({ ok: true })
    expect(callRuntime).toHaveBeenCalledWith(
      'claudePlugins.profileStart',
      { workspaceId: REPO.id, profileId: 'p', expectedDigest: DIGEST },
      expect.any(Number)
    )
  })

  it('still refuses the start when another workspace is focused after the restart', async () => {
    answerLikeMain()
    const { fingerprint, storage } = await drawMap()
    const second = await startWorker(storage, OTHER)
    const answer = await second.request('universe.start', {
      profileId: 'p',
      expectedDigest: DIGEST,
      fingerprint
    })
    expect(answer).toMatchObject({ ok: false, code: 'workspace_changed' })
    expect(callRuntime).not.toHaveBeenCalledWith(
      'claudePlugins.profileStart',
      expect.anything(),
      expect.anything()
    )
  })

  it('posts neither the key nor the workspace id to a panel', async () => {
    answerLikeMain()
    const { storage } = await drawMap()
    const keys = Object.values(storage).map(String)
    expect(keys).toHaveLength(1)
    const second = await startWorker(storage)
    const text = JSON.stringify([await second.request('universe.read'), second.posts, second.logs])
    expect(text).not.toContain(keys[0])
    expect(text).not.toContain(REPO.id)
  })
})
