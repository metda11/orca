import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { isProcessAlive, waitForProcessExit } from './fixture-server-liveness.mjs'

// Why a temp root: fixture-paths.mjs derives state, lock and server script from its own location, so copies of
// the real client modules there drive ensureFixtureServer against a stand-in server without touching .cache/.
const root = mkdtempSync(path.join(tmpdir(), 'orca-fixture-client-'))
const scriptDir = path.join(root, 'config', 'scripts', 'component-fixtures')
const cacheDir = path.join(root, '.cache', 'fixtures')
const statePath = path.join(cacheDir, 'server.json')
const lockPath = path.join(cacheDir, 'server.lock')
const pidsPath = path.join(root, 'server-pids.log')
const ELAPSED_PAST_STALE_LOCK_S = 200

// Stand-in fixture server: [mode, delayMs]. ready = serve health, write server.json, drop the lock;
// fail = drop the lock and exit 1; die = exit and leave the lock.
const STAND_IN_SERVER = `
import { appendFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { serverLockPath, serverStatePath } from './fixture-paths.mjs'

appendFileSync(${JSON.stringify(pidsPath)}, process.pid + '\\n')
const [mode = 'ready', delayMs = process.env.FIXTURE_TEST_DELAY_MS ?? '0'] = process.argv.slice(2)
setTimeout(() => {
  if (mode !== 'ready') {
    if (mode === 'fail') rmSync(serverLockPath, { force: true })
    process.exit(1)
  }
  const server = createServer((req, res) => res.end(JSON.stringify({ ok: true, pid: process.pid })))
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    writeFileSync(serverStatePath, JSON.stringify({ pid: process.pid, port, url: 'http://127.0.0.1:' + port }))
    rmSync(serverLockPath, { force: true })
  })
}, Number(delayMs))
`

// Listens, reports its port, then blocks its event loop like a cold Vite dependency scan.
const BLOCKED_SERVER = `
const server = require('node:http').createServer((req, res) => res.end('{"ok":true}'))
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(server.address().port + '\\n', () => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0)
  })
})`

let ensureFixtureServer
const children = []

beforeAll(async () => {
  mkdirSync(scriptDir, { recursive: true })
  mkdirSync(cacheDir, { recursive: true })
  for (const name of [
    'fixture-paths.mjs',
    'fixture-server-client.mjs',
    'fixture-server-liveness.mjs'
  ]) {
    copyFileSync(path.join(import.meta.dirname, name), path.join(scriptDir, name))
  }
  writeFileSync(path.join(scriptDir, 'fixture-server.mjs'), STAND_IN_SERVER)
  writeFileSync(path.join(root, 'config', 'vite.fixtures.config.ts'), '')
  ;({ ensureFixtureServer } = await import(
    pathToFileURL(path.join(scriptDir, 'fixture-server-client.mjs')).href
  ))
})

afterEach(async () => {
  delete process.env.FIXTURE_TEST_DELAY_MS
  const pids = [
    ...children.splice(0).map((child) => child.pid),
    ...readFileOr(pidsPath, '').split('\n').map(Number).filter(Boolean)
  ]
  for (const pid of pids) {
    if (isProcessAlive(pid)) {
      process.kill(pid)
      await waitForProcessExit(pid, 5000)
    }
  }
  for (const file of [statePath, lockPath, pidsPath]) {
    rmSync(file, { force: true })
  }
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})

function readFileOr(file, fallback) {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return fallback
  }
}

function readState() {
  return JSON.parse(readFileOr(statePath, 'null'))
}

function spawnTracked(args, options) {
  const child = spawn(process.execPath, args, { windowsHide: true, ...options })
  children.push(child)
  return child
}

function ageStartLockPastStaleLimit() {
  const past = Date.now() / 1000 - ELAPSED_PAST_STALE_LOCK_S
  utimesSync(lockPath, past, past)
}

// A start begun by another call: the stand-in server named in its start lock.
function startOtherCallsServer(mode, delayMs) {
  const child = spawnTracked([path.join(scriptDir, 'fixture-server.mjs'), mode, String(delayMs)], {
    cwd: root,
    stdio: 'ignore'
  })
  writeFileSync(lockPath, String(child.pid))
  return child
}

// fail removes the lock like a failed start; die leaves it naming a dead process like a kill by PID.
it.each(['fail', 'die'])(
  'stops waiting once the server another call started exits before it is ready (%s)',
  async (mode) => {
    startOtherCallsServer(mode, 1000)
    const onStart = vi.fn()

    await expect(ensureFixtureServer({ onStart })).rejects.toThrow(
      'started by another call stopped before it was ready'
    )
    expect(onStart).not.toHaveBeenCalled()
  }
)

it('names its own server in the start lock, so a call after 150 s waits for it', async () => {
  process.env.FIXTURE_TEST_DELAY_MS = '2000'
  const first = ensureFixtureServer()
  await vi.waitFor(() => expect(Number.parseInt(readFileOr(lockPath, ''), 10)).toBeGreaterThan(0))
  ageStartLockPastStaleLimit()
  const onSecondStart = vi.fn()

  const [a, b] = await Promise.all([first, ensureFixtureServer({ onStart: onSecondStart })])

  expect(onSecondStart).not.toHaveBeenCalled()
  expect(b.url).toBe(a.url)
  expect(readFileOr(pidsPath, '').trim().split('\n')).toHaveLength(1)
})

it('waits for a recorded busy server and starts one new server only after it exits', async () => {
  const blocked = spawnTracked(['-e', BLOCKED_SERVER], { stdio: ['ignore', 'pipe', 'inherit'] })
  const [chunk] = await once(blocked.stdout, 'data')
  const port = Number.parseInt(String(chunk), 10)
  writeFileSync(
    statePath,
    JSON.stringify({ pid: blocked.pid, port, url: `http://127.0.0.1:${port}` })
  )
  const onBusy = vi.fn(() => setTimeout(() => blocked.kill(), 1500))
  let busyServerAliveAtStart = null
  const onStart = () => {
    busyServerAliveAtStart = isProcessAlive(blocked.pid)
  }

  const server = await ensureFixtureServer({ onBusy, onStart })

  expect(onBusy).toHaveBeenCalledWith(blocked.pid)
  expect(busyServerAliveAtStart).toBe(false)
  expect(server.started).toBe(true)
  expect(readState().pid).not.toBe(blocked.pid)
})
