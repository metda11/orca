import type { EditorFailure } from '../../../../shared/agent-profile/editor/editor-failure'
import { RuntimeRpcError } from './runtime-rpc'

const REFUSED_RPC_CODES = new Set(['forbidden', 'unauthorized', 'method_not_found'])
const MAX_DETAIL_LENGTH = 200

/** Worker side: a failed call to the runtime. Only known error shapes contribute text, so nothing else can leak into the panel. */
export function failureFromRuntimeError(error: unknown): EditorFailure {
  if (!(error instanceof RuntimeRpcError)) {
    return { kind: 'failed' }
  }
  switch (error.code) {
    case 'runtime_unavailable':
      return { kind: 'runtime_unavailable' }
    case 'timeout':
      return { kind: 'timeout' }
    case 'too_large':
      return { kind: 'too_large' }
    case 'rpc_error':
      return REFUSED_RPC_CODES.has(error.rpcCode ?? '')
        ? { kind: 'refused', detail: error.rpcCode }
        : { kind: 'failed', detail: error.message.slice(0, MAX_DETAIL_LENGTH) }
    case 'invalid_response':
      return { kind: 'failed' }
  }
}
