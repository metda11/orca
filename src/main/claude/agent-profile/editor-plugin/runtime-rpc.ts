// A minimal client for Orca's local runtime socket, the same NDJSON the `orca` CLI speaks. It is
// not a documented plugin API: the worker reaches it through ORCA_USER_DATA_PATH, which Orca puts
// in a worker's environment so a worker's `orca` CLI finds the app. The bundled CLI client was
// not used because it pulls in zod and ties the bundle to this machine's package store.
import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createConnection } from 'node:net'

export type RuntimeRpcErrorCode =
  | 'runtime_unavailable'
  | 'timeout'
  | 'invalid_response'
  | 'too_large'
  | 'rpc_error'

/** Carries no request data and never the auth token. */
export class RuntimeRpcError extends Error {
  constructor(
    readonly code: RuntimeRpcErrorCode,
    message: string,
    /** The runtime's own error code for `rpc_error`, e.g. `forbidden`. */
    readonly rpcCode?: string,
    /** A refused connection: Orca may just be restarting, so one retry on fresh metadata is fair. */
    readonly retryable = false
  ) {
    super(message)
    this.name = 'RuntimeRpcError'
  }
}

export type RuntimeMetadata = {
  runtimeId?: string
  authToken?: string | null
  transports?: { kind: string; endpoint: string }[]
}

export type SocketLike = {
  setEncoding(encoding: 'utf8'): void
  on(event: 'connect' | 'close', listener: () => void): void
  on(event: 'data', listener: (chunk: string) => void): void
  on(event: 'error', listener: (error: Error & { code?: string }) => void): void
  write(data: string): void
  destroy(): void
}

export type RuntimeRpcDeps = {
  readMetadata: () => RuntimeMetadata
  connect: (endpoint: string) => SocketLike
  /** False refuses to send the token to this endpoint. */
  isTrustedEndpoint?: (endpoint: string) => boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const MAX_REQUEST_BYTES = 1024 * 1024
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024
const CONNECT_ERRORS = new Set(['ENOENT', 'ECONNREFUSED'])

function userDataPath(): string {
  const fromEnv = process.env.ORCA_USER_DATA_PATH
  if (fromEnv) {
    return fromEnv
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'orca')
  }
  if (process.platform === 'win32') {
    return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'orca')
  }
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'orca')
}

// A relocated socket lives under shared /tmp; never send the token to a directory others can plant in.
const RELOCATED_SOCKET_PREFIX = '/tmp/.orca-daemon-'

function isPrivateSocketDir(endpoint: string): boolean {
  const uid = process.getuid?.()
  if (uid === undefined || !endpoint.startsWith(`${RELOCATED_SOCKET_PREFIX}${uid}/`)) {
    return true
  }
  const runtimeDir = dirname(endpoint)
  return [dirname(runtimeDir), runtimeDir].every((dir) => {
    try {
      const entry = lstatSync(dir)
      return entry.isDirectory() && entry.uid === uid && (entry.mode & 0o077) === 0
    } catch {
      return false
    }
  })
}

export const defaultRuntimeDeps: RuntimeRpcDeps = {
  isTrustedEndpoint: isPrivateSocketDir,
  readMetadata: () => {
    try {
      return JSON.parse(readFileSync(join(userDataPath(), 'orca-runtime.json'), 'utf8'))
    } catch {
      throw new RuntimeRpcError('runtime_unavailable', 'Orca runtime metadata could not be read.')
    }
  },
  connect: (endpoint) => createConnection(endpoint)
}

function endpointOf(metadata: RuntimeMetadata): { endpoint: string; token: string } {
  const transport = metadata.transports?.find(
    (candidate) => candidate.kind === 'named-pipe' || candidate.kind === 'unix'
  )
  if (!transport || typeof metadata.authToken !== 'string' || metadata.authToken === '') {
    throw new RuntimeRpcError('runtime_unavailable', 'Orca runtime metadata is incomplete.')
  }
  return { endpoint: transport.endpoint, token: metadata.authToken }
}

function exchange(
  deps: RuntimeRpcDeps,
  metadata: RuntimeMetadata,
  method: string,
  params: unknown,
  timeoutMs: number
): Promise<unknown> {
  const { endpoint, token } = endpointOf(metadata)
  if (deps.isTrustedEndpoint && !deps.isTrustedEndpoint(endpoint)) {
    return Promise.reject(
      new RuntimeRpcError('runtime_unavailable', 'The Orca socket directory is not private.')
    )
  }
  const id = randomUUID()
  const request = `${JSON.stringify({ id, authToken: token, method, params })}\n`
  if (Buffer.byteLength(request, 'utf8') > MAX_REQUEST_BYTES) {
    return Promise.reject(new RuntimeRpcError('too_large', 'The request is too large for Orca.'))
  }
  return new Promise((resolve, reject) => {
    const socket = deps.connect(endpoint)
    let pending = ''
    let settled = false
    let timer: ReturnType<typeof setTimeout>
    const finish = (outcome: { value: unknown } | { error: Error }): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      pending = ''
      socket.destroy()
      if ('error' in outcome) {
        reject(outcome.error)
      } else {
        resolve(outcome.value)
      }
    }
    const arm = (): void => {
      clearTimeout(timer)
      timer = setTimeout(
        () => finish({ error: new RuntimeRpcError('timeout', 'Orca did not answer in time.') }),
        timeoutMs
      )
    }
    const invalid = (): void =>
      finish({ error: new RuntimeRpcError('invalid_response', 'Orca sent an unreadable answer.') })
    arm()
    socket.setEncoding('utf8')
    socket.on('error', (error) => {
      finish({
        error: new RuntimeRpcError(
          'runtime_unavailable',
          'Orca is not reachable.',
          undefined,
          CONNECT_ERRORS.has(error.code ?? '')
        )
      })
    })
    socket.on('close', () =>
      finish({ error: new RuntimeRpcError('runtime_unavailable', 'Orca closed the connection.') })
    )
    socket.on('connect', () => socket.write(request))
    socket.on('data', (chunk) => {
      pending += chunk
      if (pending.length > MAX_RESPONSE_BYTES) {
        finish({ error: new RuntimeRpcError('too_large', 'Orca sent too large an answer.') })
        return
      }
      let newline = pending.indexOf('\n')
      while (newline !== -1 && !settled) {
        const line = pending.slice(0, newline).trim()
        pending = pending.slice(newline + 1)
        newline = pending.indexOf('\n')
        if (line === '') {
          continue
        }
        let frame: unknown
        try {
          frame = JSON.parse(line)
        } catch {
          invalid()
          return
        }
        if (!isRecord(frame)) {
          invalid()
          return
        }
        if (frame._keepalive === true) {
          arm()
          continue
        }
        if (frame.id !== id) {
          invalid()
          return
        }
        const meta = isRecord(frame._meta) ? frame._meta : undefined
        if (
          typeof meta?.runtimeId === 'string' &&
          metadata.runtimeId !== undefined &&
          meta.runtimeId !== metadata.runtimeId
        ) {
          finish({
            error: new RuntimeRpcError('runtime_unavailable', 'Orca restarted during the request.')
          })
          return
        }
        if (frame.ok === true) {
          finish({ value: frame.result })
        } else if (frame.ok === false) {
          const error = isRecord(frame.error) ? frame.error : undefined
          finish({
            error: new RuntimeRpcError(
              'rpc_error',
              typeof error?.message === 'string' ? error.message : 'Orca refused the request.',
              typeof error?.code === 'string' ? error.code : undefined
            )
          })
        } else {
          invalid()
        }
        return
      }
    })
  })
}

/**
 * One request to the local runtime. A refused connection re-reads the metadata once, because Orca
 * rewrites it on restart; a second failure is `runtime_unavailable`.
 */
export async function callRuntime<T = unknown>(
  method: string,
  params: unknown,
  timeoutMs: number,
  deps: RuntimeRpcDeps = defaultRuntimeDeps
): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the caller names the shared type Orca's own handler returns for this method; the envelope was checked above.
      return (await exchange(deps, deps.readMetadata(), method, params, timeoutMs)) as T
    } catch (error) {
      lastError = error
      if (!(error instanceof RuntimeRpcError && error.retryable)) {
        throw error
      }
    }
  }
  throw lastError
}
