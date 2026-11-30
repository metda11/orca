import { describe, expect, it } from 'vitest'
import { failureFromPanelRequestError } from '../../../../../fork-plugins/agent-profile-editor/src/editor-failure'
import { failureFromRuntimeError } from '../../../../../fork-plugins/agent-profile-editor/src/editor-request-error'
import { RuntimeRpcError } from '../../../../../fork-plugins/agent-profile-editor/src/runtime-rpc'

describe('failureFromRuntimeError', () => {
  it('maps each runtime failure to the reason the panel explains', () => {
    expect(failureFromRuntimeError(new RuntimeRpcError('runtime_unavailable', 'x'))).toEqual({
      kind: 'runtime_unavailable'
    })
    expect(failureFromRuntimeError(new RuntimeRpcError('timeout', 'x'))).toEqual({
      kind: 'timeout'
    })
    expect(failureFromRuntimeError(new RuntimeRpcError('too_large', 'x'))).toEqual({
      kind: 'too_large'
    })
    expect(failureFromRuntimeError(new RuntimeRpcError('invalid_response', 'x'))).toEqual({
      kind: 'failed'
    })
  })

  it('reads a permission refusal as refused and any other runtime error as failed with its text', () => {
    expect(failureFromRuntimeError(new RuntimeRpcError('rpc_error', 'no', 'forbidden'))).toEqual({
      kind: 'refused',
      detail: 'forbidden'
    })
    expect(
      failureFromRuntimeError(new RuntimeRpcError('rpc_error', 'boom', 'internal_error'))
    ).toEqual({ kind: 'failed', detail: 'boom' })
  })

  it('does not pass the text of an unknown error on to the panel', () => {
    expect(failureFromRuntimeError(new Error('authToken=abc123'))).toEqual({ kind: 'failed' })
    expect(failureFromRuntimeError('authToken=abc123')).toEqual({ kind: 'failed' })
  })
})

describe('failureFromPanelRequestError', () => {
  it('maps the host error codes of plugin.request', () => {
    expect(failureFromPanelRequestError({ code: 'timeout' })).toEqual({ kind: 'timeout' })
    expect(failureFromPanelRequestError({ code: 'too_large' })).toEqual({ kind: 'too_large' })
    expect(failureFromPanelRequestError({ code: 'capability_denied' })).toMatchObject({
      kind: 'refused'
    })
    expect(failureFromPanelRequestError({ code: 'unavailable' })).toMatchObject({ kind: 'failed' })
    expect(failureFromPanelRequestError(new Error('x'))).toEqual({ kind: 'failed' })
  })
})
