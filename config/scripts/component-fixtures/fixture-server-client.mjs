import { spawn } from 'node:child_process'
import { closeSync, openSync, readFileSync, unlinkSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import {
  fixtureCacheDir,
  fixtureServerCodeStamp,
  repoRoot,
  serverLockPath,
  serverLogPath,
  serverScriptPath,
  serverStatePath
} from './fixture-paths.mjs'
import {
  SERVER_START_TIMEOUT_MS,
  isProcessAlive,
  isRecordedServerBusy,
  isStartLockFileHeld,
  isStartLockFileStale,
  recordStartLockOwner,
  waitForBusyServer,
  waitForProcessExit
} from './fixture-server-liveness.mjs'

// Why: a cold start on Windows (Vite dependency scan, Tailwind source scan, first page load) took up to 14 minutes.
const STARTUP_TIMEOUT_MS = SERVER_START_TIMEOUT_MS
const STALE_LOCK_MS = 150_000
const STOP_TIMEOUT_MS = 15_000

function readServerState() {
  try {
    return JSON.parse(readFileSync(serverStatePath, 'utf8'))
  } catch {
    return null
  }
}

async function probeServer(state) {
  return Boolean(state) && (await readServerHealth(state))?.pid === state.pid
}

async function readServerHealth(state) {
  if (!state?.url) {
    return null
  }
  try {
    const response = await fetch(`${state.url}/__fixtures/health`, {
      signal: AbortSignal.timeout(2000)
    })
    const body = await response.json()
    return body.ok === true ? body : null
  } catch {
    return null
  }
}

function tryAcquireStartLock() {
  try {
    closeSync(openSync(serverLockPath, 'wx'))
    return true
  } catch {
    try {
      if (isStartLockFileStale(serverLockPath, STALE_LOCK_MS, STARTUP_TIMEOUT_MS)) {
        unlinkSync(serverLockPath)
        return tryAcquireStartLock()
      }
    } catch {
      return tryAcquireStartLock()
    }
    return false
  }
}

// Why lock first: a starting server writes server.json before it removes the lock.
function isOtherStartPending(existing) {
  if (isStartLockFileHeld(serverLockPath, STALE_LOCK_MS, STARTUP_TIMEOUT_MS)) {
    return true
  }
  const state = readServerState()
  return Boolean(state) && state.pid !== existing?.pid && isProcessAlive(state.pid)
}

function startServerProcess() {
  const log = openSync(serverLogPath, 'w')
  const child = spawn(process.execPath, [serverScriptPath], {
    cwd: repoRoot,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
    env: process.env
  })
  child.unref()
  closeSync(log)
  return child
}

function readLogTail() {
  try {
    return readFileSync(serverLogPath, 'utf8').split('\n').slice(-20).join('\n')
  } catch {
    return ''
  }
}

/** Returns the running fixture server, starting a detached one if needed. */
export async function ensureFixtureServer({ onStart, onBusy } = {}) {
  const existing = readServerState()
  let health = await readServerHealth(existing)
  if (!health && (await isRecordedServerBusy(existing))) {
    onBusy?.(existing.pid)
    health = await waitForBusyServer(existing, readServerHealth, STARTUP_TIMEOUT_MS)
  }
  if (health && health.pid === existing?.pid) {
    if (health.codeStamp === fixtureServerCodeStamp()) {
      return { url: existing.url, started: false }
    }
    await callFixtureServer(existing.url, 'stop', {}).catch(() => {})
    await waitForProcessExit(existing.pid, STOP_TIMEOUT_MS)
  }
  await mkdir(fixtureCacheDir, { recursive: true })
  let exited = false
  let child = null
  if (tryAcquireStartLock()) {
    onStart?.()
    child = startServerProcess()
    recordStartLockOwner(serverLockPath, child.pid)
    child.once('exit', () => {
      exited = true
    })
  }
  const deadline = Date.now() + STARTUP_TIMEOUT_MS
  while (Date.now() < deadline) {
    const state = readServerState()
    if (state && state.pid !== existing?.pid && (await probeServer(state))) {
      return { url: state.url, started: true }
    }
    if (exited) {
      throw new Error(`Fixture server exited during startup:\n${readLogTail()}`)
    }
    if (!child && !isOtherStartPending(existing)) {
      throw new Error(
        `Fixture server started by another call stopped before it was ready:\n${readLogTail()}`
      )
    }
    await delay(150)
  }
  throw new Error(`Fixture server did not start in time. Log tail:\n${readLogTail()}`)
}

export async function callFixtureServer(url, endpoint, body) {
  const response = await fetch(`${url}/__fixtures/${endpoint}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const payload = await response.json()
  if (!response.ok) {
    throw new Error(payload.error ?? `Fixture server returned ${response.status}`)
  }
  return payload
}

export async function stopFixtureServer() {
  const state = readServerState()
  if (!(await probeServer(state))) {
    return false
  }
  await callFixtureServer(state.url, 'stop', {})
  return true
}
