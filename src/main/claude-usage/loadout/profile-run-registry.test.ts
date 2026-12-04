import { mkdtemp, open, readdir, rm } from 'node:fs/promises'
import * as fsPromises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  bindProfileRunSession,
  detachProfilePane,
  profilePaneBindings,
  profileRunRegistryPath,
  readProfilePaneBindings,
  readProfileRuns,
  recordProfileRun,
  type ProfileRunRecord
} from './profile-run-registry'

const actualFs = vi.hoisted(() => ({
  rename: null as unknown as typeof fsPromises.rename,
  readFile: null as unknown as typeof fsPromises.readFile
}))
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof fsPromises>()
  actualFs.rename = actual.rename
  actualFs.readFile = actual.readFile
  return { ...actual, rename: vi.fn(actual.rename), readFile: vi.fn(actual.readFile) }
})

const SOLL = { enabledPlugins: null, mcpServers: null, model: null, orgPlugins: [] }

function record(runId: string, paneKey: string, startedAt: number): ProfileRunRecord {
  return {
    runId,
    profileId: `p-${runId}`,
    profileName: `Profile ${runId}`,
    cwd: '/repo',
    paneKey,
    startedAt,
    soll: SOLL
  }
}

function fsError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${code}: simulated`), { code })
}

let dir: string | null = null

afterEach(async () => {
  vi.mocked(fsPromises.rename).mockImplementation(actualFs.rename)
  vi.mocked(fsPromises.readFile).mockImplementation(actualFs.readFile)
  if (dir) {
    await rm(dir, { recursive: true, force: true })
    dir = null
  }
})

async function setup(...records: ProfileRunRecord[]): Promise<string> {
  dir = await mkdtemp(join(tmpdir(), 'orca-runs-'))
  for (const entry of records) {
    await recordProfileRun(dir, entry)
  }
  return dir
}

async function leftoverTempFiles(root: string): Promise<string[]> {
  return (await readdir(join(root, 'agent-profiles'))).filter((name) => name.endsWith('.tmp'))
}

function registryText(root: string): Promise<string> {
  return actualFs.readFile(profileRunRegistryPath(root), 'utf-8')
}

describe('profile run registry pane binding', () => {
  it('pins the newest run of the pane to the first session its hook reports', async () => {
    const root = await setup(record('r1', 'tab:a', 1_000), record('r2', 'tab:a', 2_000))
    await bindProfileRunSession(root, 'tab:a', 's-1', 2_500)
    await bindProfileRunSession(root, 'tab:a', 's-2', 3_000)
    const runs = await readProfileRuns(root)
    expect(runs.map((r) => r.sessionId)).toEqual([undefined, 's-1'])
  })

  it('ignores an event older than the start and a pane without a run', async () => {
    const root = await setup(record('r1', 'tab:a', 5_000))
    await bindProfileRunSession(root, 'tab:a', 's-old', 4_000)
    await bindProfileRunSession(root, 'tab:other', 's-x', 9_000)
    expect((await readProfileRuns(root))[0].sessionId).toBeUndefined()
  })

  it('names the attached run per pane and drops it once a plain start took the pane over', async () => {
    const root = await setup(record('r1', 'tab:a', 1_000), record('r2', 'tab:b', 2_000))
    await bindProfileRunSession(root, 'tab:a', 's-1', 1_500)
    expect(await readProfilePaneBindings(root)).toEqual({
      'tab:a': { runId: 'r1', profileId: 'p-r1', profileName: 'Profile r1', sessionId: 's-1' },
      'tab:b': { runId: 'r2', profileId: 'p-r2', profileName: 'Profile r2', sessionId: null }
    })
    await detachProfilePane(root, 'tab:a', 3_000)
    const bindings = await readProfilePaneBindings(root)
    expect(Object.keys(bindings)).toEqual(['tab:b'])
    // The session link survives, so usage attribution is unaffected by the header.
    expect((await readProfileRuns(root))[0].sessionId).toBe('s-1')
  })

  it('shows a profile started again in a detached pane', () => {
    const detached = { ...record('r1', 'tab:a', 1_000), detachedAt: 2_000 }
    expect(Object.keys(profilePaneBindings([detached, record('r2', 'tab:a', 3_000)]))).toEqual([
      'tab:a'
    ])
  })

  it('reads the pane bindings after a write that is already queued', async () => {
    const root = await setup(record('r1', 'tab:a', 1_000))
    const bind = bindProfileRunSession(root, 'tab:a', 's-1', 1_500)
    // Why: the header chip asks on the same hook event that triggers the bind (#164).
    const bindings = await readProfilePaneBindings(root)
    await bind
    expect(bindings['tab:a']?.sessionId).toBe('s-1')
  })
})

describe('profile run registry on a locked runs.json (#164)', () => {
  it('retries the replace while a reader holds runs.json and leaves no temp file', async () => {
    const root = await setup(record('r1', 'tab:a', 1_000))
    vi.mocked(fsPromises.rename)
      .mockRejectedValueOnce(fsError('EPERM'))
      .mockRejectedValueOnce(fsError('EPERM'))
    await bindProfileRunSession(root, 'tab:a', 's-1', 1_500)
    expect((await readProfileRuns(root))[0].sessionId).toBe('s-1')
    expect(await leftoverTempFiles(root)).toEqual([])
  })

  it('records a run after a transient lock', async () => {
    const root = await setup(record('r1', 'tab:a', 1_000))
    vi.mocked(fsPromises.rename).mockRejectedValueOnce(fsError('EBUSY'))
    await recordProfileRun(root, record('r2', 'tab:b', 2_000))
    expect((await readProfileRuns(root)).map((run) => run.runId)).toEqual(['r1', 'r2'])
  })

  it('gives up on a lasting lock, removes its temp file and keeps runs.json as it was', async () => {
    const root = await setup(record('r1', 'tab:a', 1_000))
    const before = await registryText(root)
    vi.mocked(fsPromises.rename).mockRejectedValue(fsError('EPERM'))
    await expect(bindProfileRunSession(root, 'tab:a', 's-1', 1_500)).rejects.toMatchObject({
      code: 'EPERM'
    })
    expect(await leftoverTempFiles(root)).toEqual([])
    expect(await registryText(root)).toBe(before)
  })

  it('does not shrink runs.json when it cannot be read', async () => {
    const root = await setup(record('r1', 'tab:a', 1_000), record('r2', 'tab:b', 2_000))
    const before = await registryText(root)
    vi.mocked(fsPromises.readFile).mockRejectedValue(fsError('EIO'))
    await expect(recordProfileRun(root, record('r3', 'tab:c', 3_000))).rejects.toMatchObject({
      code: 'EIO'
    })
    expect(await registryText(root)).toBe(before)
  })

  it.skipIf(process.platform !== 'win32')(
    'binds while another handle has runs.json open (real Windows file system)',
    async () => {
      const root = await setup(record('r1', 'tab:a', 1_000))
      const reader = await open(profileRunRegistryPath(root), 'r')
      const closed = new Promise<void>((resolve) => {
        setTimeout(() => void reader.close().then(resolve), 50)
      })
      await bindProfileRunSession(root, 'tab:a', 's-1', 1_500)
      await closed
      expect((await readProfileRuns(root))[0].sessionId).toBe('s-1')
      expect(await leftoverTempFiles(root)).toEqual([])
    }
  )
})
