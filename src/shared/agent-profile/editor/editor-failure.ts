// What the panel shows for a failed request. No Node imports: the panel bundle includes this file.

export type EditorFailureKind =
  | 'runtime_unavailable'
  | 'refused'
  | 'timeout'
  | 'too_large'
  | 'failed'

/** What the panel shows for a failed request; `detail` is Orca's own wording, when it gave one. */
export type EditorFailure = { kind: EditorFailureKind; detail?: string }

/** Panel side: a `plugin.request` that rejected before the worker could answer. */
export function failureFromPanelRequestError(error: unknown): EditorFailure {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  switch (code) {
    case 'timeout':
      return { kind: 'timeout' }
    case 'too_large':
      return { kind: 'too_large' }
    case 'capability_denied':
    case 'consent_required':
    case 'not_permitted':
      return { kind: 'refused', detail: code }
    case 'unavailable':
      return { kind: 'failed', detail: 'The plugin worker did not start.' }
    default:
      return { kind: 'failed' }
  }
}

/** Why Orca refused, when its answer says so: this Orca lacks the fork's runtime methods, or the worker's token was not accepted. */
export type RefusalCause = 'method_missing' | 'access_denied'

export function refusalCause(failure: EditorFailure): RefusalCause | undefined {
  if (failure.kind !== 'refused') {
    return undefined
  }
  switch (failure.detail) {
    case 'method_not_found':
      return 'method_missing'
    case 'forbidden':
    case 'unauthorized':
      return 'access_denied'
    default:
      return undefined
  }
}
