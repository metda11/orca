import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import {
  callRuntime,
  RuntimeRpcError,
  type RuntimeMetadata,
  type RuntimeRpcDeps,
  type SocketLike
} from '../../../../../fork-plugins/agent-profile-editor/src/runtime-rpc'

const TOKEN = 'secret-token-123'
const METADATA: RuntimeMetadata = {
  runtimeId: 'rt-1',
  authToken: TOKEN,
  transports: [{ kind: 'named-pipe', endpoint: '\\\\.\\pipe\\orca-test' }]
}

type Script = (
  request: { id: string; method: string; authToken: string },
  send: (text: string) => void
) => void

class FakeSocket extends EventEmitter implements SocketLike {
  constructor(private readonly onWrite: (data: string) => void) {
    super()
  }
  setEncoding(): void {}
  destroy(): void {}
  write(data: string): void {
    this.onWrite(data)
  }
}

function fakeDeps(
  script: Script,
  options: {
    connectError?: string | ((attempt: number) => string | undefined)
    metadata?: () => RuntimeMetadata
  } = {}
) {
  const requests: string[] = []
  const log = { reads: 0, connects: 0, requests }
  const deps: RuntimeRpcDeps = {
    readMetadata: () => {
      log.reads += 1
      return options.metadata ? options.metadata() : METADATA
    },
    isTrustedEndpoint: () => true,
    connect: () => {
      log.connects += 1
      const socket = new FakeSocket((data) => {
        requests.push(data)
        script(JSON.parse(data), (text) => socket.emit('data', text))
      })
      queueMicrotask(() => {
        const failure =
          typeof options.connectError === 'function'
            ? options.connectError(log.connects)
            : options.connectError
        if (failure) {
          socket.emit('error', Object.assign(new Error('x'), { code: failure }))
        } else {
          socket.emit('connect')
        }
      })
      return socket
    }
  }
  return { deps, log }
}

const ok = (id: string, result: unknown, runtimeId = 'rt-1') =>
  `${JSON.stringify({ id, ok: true, result, _meta: { runtimeId } })}\n`

describe('callRuntime', () => {
  it('sends the NDJSON request the CLI sends and returns the result', async () => {
    const { deps, log } = fakeDeps((request, send) => send(ok(request.id, { answer: 42 })))
    await expect(callRuntime('status.get', { a: 1 }, 1000, deps)).resolves.toEqual({ answer: 42 })
    expect(log.requests).toHaveLength(1)
    expect(log.requests[0].endsWith('\n')).toBe(true)
    expect(JSON.parse(log.requests[0])).toMatchObject({
      method: 'status.get',
      params: { a: 1 },
      authToken: TOKEN
    })
  })

  it('reassembles a frame that arrives in fragments and skips blank lines and keepalives', async () => {
    const { deps } = fakeDeps((request, send) => {
      const frame = ok(request.id, { big: 'x'.repeat(50) })
      send('\n{"_keepalive":true}\n\n')
      send(frame.slice(0, 7))
      send(frame.slice(7, 30))
      send(frame.slice(30))
    })
    await expect(callRuntime('m', {}, 1000, deps)).resolves.toEqual({ big: 'x'.repeat(50) })
  })

  it('rejects an answer with another id as an invalid response', async () => {
    const { deps } = fakeDeps((_request, send) => send(ok('someone-else', {})))
    await expect(callRuntime('m', {}, 1000, deps)).rejects.toMatchObject({
      code: 'invalid_response'
    })
  })

  it('rejects an unreadable frame', async () => {
    const { deps } = fakeDeps((_request, send) => send('not json\n'))
    await expect(callRuntime('m', {}, 1000, deps)).rejects.toMatchObject({
      code: 'invalid_response'
    })
  })

  it('surfaces the runtime error code of a refused call', async () => {
    const { deps } = fakeDeps((request, send) =>
      send(
        `${JSON.stringify({ id: request.id, ok: false, error: { code: 'forbidden', message: 'no' }, _meta: { runtimeId: 'rt-1' } })}\n`
      )
    )
    await expect(callRuntime('m', {}, 1000, deps)).rejects.toMatchObject({
      code: 'rpc_error',
      rpcCode: 'forbidden',
      message: 'no'
    })
  })

  it('reads the metadata again after a refused connection and then reports the runtime as unavailable', async () => {
    const { deps, log } = fakeDeps(() => undefined, { connectError: 'ENOENT' })
    await expect(callRuntime('m', {}, 1000, deps)).rejects.toMatchObject({
      code: 'runtime_unavailable'
    })
    expect(log.reads).toBe(2)
    expect(log.connects).toBe(2)
  })

  it('succeeds when the second attempt reaches a restarted runtime', async () => {
    let reads = 0
    const { deps } = fakeDeps((request, send) => send(ok(request.id, 'fresh', 'rt-2')), {
      connectError: (attempt) => (attempt === 1 ? 'ECONNREFUSED' : undefined),
      metadata: () => {
        reads += 1
        return { ...METADATA, runtimeId: reads === 1 ? 'rt-1' : 'rt-2' }
      }
    })
    await expect(callRuntime('m', {}, 1000, deps)).resolves.toBe('fresh')
    expect(reads).toBe(2)
  })

  it('does not accept an answer from a different runtime than the one it read', async () => {
    const { deps } = fakeDeps((request, send) => send(ok(request.id, {}, 'rt-other')))
    await expect(callRuntime('m', {}, 1000, deps)).rejects.toMatchObject({
      code: 'runtime_unavailable'
    })
  })

  it('times out when Orca stays silent', async () => {
    const { deps } = fakeDeps(() => undefined)
    await expect(callRuntime('m', {}, 20, deps)).rejects.toMatchObject({ code: 'timeout' })
  })

  it('refuses an oversized request without connecting', async () => {
    const { deps, log } = fakeDeps(() => undefined)
    await expect(
      callRuntime('m', { blob: 'x'.repeat(1024 * 1024) }, 1000, deps)
    ).rejects.toMatchObject({ code: 'too_large' })
    expect(log.connects).toBe(0)
  })

  it('never sends the token to an endpoint it does not trust', async () => {
    const { deps, log } = fakeDeps(() => undefined)
    await expect(
      callRuntime('m', {}, 1000, { ...deps, isTrustedEndpoint: () => false })
    ).rejects.toMatchObject({ code: 'runtime_unavailable' })
    expect(log.connects).toBe(0)
  })

  it('keeps the token out of every error', async () => {
    const failures: unknown[] = []
    const scripts: Script[] = [
      (_request, send) => send('garbage\n'),
      (_request, send) => send(ok('other', {})),
      () => undefined
    ]
    for (const script of scripts) {
      const { deps } = fakeDeps(script)
      await callRuntime('m', { token: TOKEN }, 20, deps).catch((error) => failures.push(error))
    }
    const incomplete = fakeDeps(() => undefined, { metadata: () => ({ transports: [] }) })
    await callRuntime('m', {}, 20, incomplete.deps).catch((error) => failures.push(error))
    expect(failures).toHaveLength(4)
    for (const failure of failures) {
      expect(failure).toBeInstanceOf(RuntimeRpcError)
      expect(failure).toBeInstanceOf(Error)
      expect(JSON.stringify(failure)).not.toContain(TOKEN)
      expect(failure instanceof Error ? failure.message : '').not.toContain(TOKEN)
    }
  })
})
