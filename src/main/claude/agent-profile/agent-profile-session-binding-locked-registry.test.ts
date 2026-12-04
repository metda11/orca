import { mkdtemp, open, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  profileRunRegistryPath,
  readProfileRuns,
  recordProfileRun
} from '../../claude-usage/loadout/profile-run-registry'
import { installProfileRunSessionBinding } from './agent-profile-session-binding'

const SOLL = { enabledPlugins: null, mcpServers: null, model: null, orgPlugins: [] }
const ROUNDS = 20
const READ_FOR_MS = 150
const LONG_LOCK_MS = 1_500

type Status = { paneKey: string; providerSession?: { id: string }; receivedAt: number }

/** Another reader of runs.json (header chip, usage service) that keeps a handle open on and off. */
async function readContinuously(root: string, forMs: number): Promise<void> {
  const until = Date.now() + forMs
  while (Date.now() < until) {
    await readProfileRuns(root)
  }
}

// Why Windows only: replacing a file another handle has open fails there (EPERM), which is the #164 race.
describe.skipIf(process.platform !== 'win32')(
  'session binding while other readers hold runs.json (#164)',
  () => {
    let root: string | null = null
    afterEach(async () => {
      vi.restoreAllMocks()
      if (root) {
        await rm(root, { recursive: true, force: true })
        root = null
      }
    })

    it('binds every run although a reader holds the file at the first SessionStart', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'orca-binding-'))
      root = dir
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      let emit: (status: Status) => void = () => undefined
      const stop = installProfileRunSessionBinding(
        {
          subscribeEnrichedStatus: (listener) => {
            emit = listener
            return () => undefined
          }
        },
        dir
      )
      for (let round = 0; round < ROUNDS; round++) {
        const paneKey = `tab:${round}`
        await recordProfileRun(dir, {
          runId: `r${round}`,
          profileId: 'p',
          profileName: 'Profile',
          cwd: null,
          paneKey,
          startedAt: Date.now(),
          soll: SOLL
        })
        const status = { paneKey, providerSession: { id: `s-${round}` }, receivedAt: Date.now() }
        const reading = readContinuously(dir, READ_FOR_MS)
        emit(status)
        await reading
        // Claude reports SessionStart twice; the binding skips the second one, the first one's write binds.
        emit({ ...status, receivedAt: Date.now() })
      }
      await vi.waitFor(
        async () => {
          const bound = (await readProfileRuns(dir)).filter((run) => run.sessionId)
          expect(bound.length).toBe(ROUNDS)
        },
        { timeout: 5_000, interval: 100 }
      )
      const runs = await readProfileRuns(dir)
      expect(runs.every((run, at) => run.sessionId === `s-${at}`)).toBe(true)
      expect(
        (await readdir(join(dir, 'agent-profiles'))).filter((n) => n.endsWith('.tmp'))
      ).toEqual([])
      stop()
    })

    it('binds a run without a later event although the file stays locked past the registry retries', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'orca-binding-'))
      root = dir
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      let emit: (status: Status) => void = () => undefined
      const stop = installProfileRunSessionBinding(
        {
          subscribeEnrichedStatus: (listener) => {
            emit = listener
            return () => undefined
          }
        },
        dir
      )
      await recordProfileRun(dir, {
        runId: 'r0',
        profileId: 'p',
        profileName: 'Profile',
        cwd: null,
        paneKey: 'tab:0',
        startedAt: Date.now(),
        soll: SOLL
      })
      // Why 1.5 s: longer than the registry's own retries (~1.2 s); a run without a turn sends no later event.
      const reader = await open(profileRunRegistryPath(dir), 'r')
      const closed = new Promise<void>((resolve) => {
        setTimeout(() => void reader.close().then(resolve), LONG_LOCK_MS)
      })
      emit({ paneKey: 'tab:0', providerSession: { id: 's-0' }, receivedAt: Date.now() })
      await closed
      await vi.waitFor(async () => expect((await readProfileRuns(dir))[0].sessionId).toBe('s-0'), {
        timeout: 6_000,
        interval: 100
      })
      expect(console.warn).toHaveBeenCalledTimes(1)
      expect(
        (await readdir(join(dir, 'agent-profiles'))).filter((n) => n.endsWith('.tmp'))
      ).toEqual([])
      stop()
    }, 10_000)
  }
)
