// Why: a cold Vite dependency scan can block the fixture server's event loop for minutes (measured on
// Windows: about ten), so a missed health check does not mean the server is gone. Starting a second server
// then races the first for the same Vite cache (EPERM on rename) and leaves the first one orphaned.
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

// Why one place: waiting calls and the start lock must outlast the server's own ready budget, which a blocked
// event loop can overrun by one stretch (measured up to six minutes); else a second server starts on its cache.
export const SERVER_READY_BUDGET_MS = 20 * 60_000
export const SERVER_START_TIMEOUT_MS = SERVER_READY_BUDGET_MS + 10 * 60_000

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false
  }
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

// The kernel completes the TCP handshake even while the server's event loop is blocked.
function isPortAccepting(port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const socket = connect({ port, host: '127.0.0.1' })
    const finish = (accepting) => {
      socket.destroy()
      resolve(accepting)
    }
    socket.setTimeout(timeoutMs, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

/** A recorded server that misses its health check but still owns its process and port is busy, not gone. */
export async function isRecordedServerBusy(state) {
  return (
    Number.isInteger(state?.port) &&
    isProcessAlive(state.pid) &&
    (await isPortAccepting(state.port))
  )
}

/** Waits for a busy server's health; null once its process is gone, an error after timeoutMs. */
export async function waitForBusyServer(state, readHealth, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (isProcessAlive(state.pid)) {
    const health = await readHealth(state)
    if (health?.pid === state.pid) {
      return health
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Fixture server (pid ${state.pid}) did not answer for ${Math.round(timeoutMs / 60_000)} minutes. End that process and retry.`
      )
    }
    await delay(1000)
  }
  return null
}

export async function waitForProcessExit(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (isProcessAlive(pid) && Date.now() < deadline) {
    await delay(100)
  }
}

/** The start lock belongs to the server process it names while that process runs, up to maxAgeMs. */
function isStartLockStale({ ageMs, ownerPid, staleMs, maxAgeMs }) {
  if (ownerPid) {
    return ageMs > maxAgeMs || !isProcessAlive(ownerPid)
  }
  return ageMs > staleMs
}

function readStartLockOwner(lockPath) {
  try {
    return Number.parseInt(readFileSync(lockPath, 'utf8'), 10) || null
  } catch {
    return null
  }
}

export function isStartLockFileStale(lockPath, staleMs, maxAgeMs) {
  const ageMs = Date.now() - statSync(lockPath).mtimeMs
  return isStartLockStale({ ageMs, ownerPid: readStartLockOwner(lockPath), staleMs, maxAgeMs })
}

/** A missing lock is not held; another stat error counts as held, so no caller gives up on a starting server. */
export function isStartLockFileHeld(lockPath, staleMs, maxAgeMs) {
  try {
    return !isStartLockFileStale(lockPath, staleMs, maxAgeMs)
  } catch (error) {
    return error?.code !== 'ENOENT'
  }
}

/** The PID of a server that holds the start lock and still runs (it has no server.json yet), else null. */
export function readStartingServerPid(lockPath) {
  const pid = readStartLockOwner(lockPath)
  return isProcessAlive(pid) ? pid : null
}

export function recordStartLockOwner(lockPath, pid) {
  try {
    // r+ leaves no lock behind if the server already removed it.
    writeFileSync(lockPath, String(pid), { flag: 'r+' })
  } catch {}
}
