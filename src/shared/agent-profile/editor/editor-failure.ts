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
