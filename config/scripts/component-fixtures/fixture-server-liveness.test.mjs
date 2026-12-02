import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { afterEach, expect, it } from 'vitest'
import { isRecordedServerBusy, isStartLockStale } from './fixture-server-liveness.mjs'

// Listens, reports its port, then blocks its event loop like a cold Vite dependency scan.
const BLOCKED_SERVER = `
const server = require('node:http').createServer((req, res) => res.end('{"ok":true}'))
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(server.address().port + '\\n', () => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0)
  })
})`

const children = []
afterEach(() => {
  for (const child of children.splice(0)) {
    child.kill()
  }
})

async function startBlockedServer() {
  const child = spawn(process.execPath, ['-e', BLOCKED_SERVER], {
    stdio: ['ignore', 'pipe', 'inherit']
  })
  children.push(child)
  const [chunk] = await once(child.stdout, 'data')
  return { child, state: { pid: child.pid, port: Number.parseInt(String(chunk), 10) } }
}

it('treats a server with a blocked event loop as busy until its process exits', async () => {
  const { child, state } = await startBlockedServer()
  const health = await fetch(`http://127.0.0.1:${state.port}/__fixtures/health`, {
    signal: AbortSignal.timeout(1000)
  }).catch(() => null)
  expect(health).toBeNull()
  expect(await isRecordedServerBusy(state)).toBe(true)

  child.kill()
  await once(child, 'exit')
  expect(await isRecordedServerBusy(state)).toBe(false)
})

it('keeps a start lock while its server process runs, however long the cold start takes', () => {
  const limits = { staleMs: 150_000, maxAgeMs: 1_200_000 }
  expect(isStartLockStale({ ageMs: 600_000, ownerPid: process.pid, ...limits })).toBe(false)
  expect(isStartLockStale({ ageMs: 1000, ownerPid: 0x7ffffffe, ...limits })).toBe(true)
  expect(isStartLockStale({ ageMs: 200_000, ownerPid: null, ...limits })).toBe(true)
})
