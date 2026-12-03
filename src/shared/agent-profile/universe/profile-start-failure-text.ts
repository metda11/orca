// No Node imports: the plugin's panel bundles include this file.
import type { EditorFailureKind } from '../editor/editor-failure'
import type { ProfileStartRefusal } from './profile-start-decision'
import type { UniverseStartAnswer } from './universe-answers'

/** A start from the map that did not happen: main's refusal, or the worker's before or instead of asking main. */
export type ProfileStartFailure = Extract<UniverseStartAnswer, { ok: false }>

/**
 * One wording per reason a start from the map did not happen, in one UI language (the plugin's
 * catalogs, `start` section). `launchFailed` gets main's detail: an error text Orca does not translate.
 */
export type ProfileStartFailureTexts = {
  refused: Record<ProfileStartRefusal, string>
  runtime: Record<EditorFailureKind, string>
  preflightFailed: string
  agentUnsupported: string
  idInvalid: string
  launchFailed: (detail: string) => string
  workspaceChanged: string
  inProgress: string
}

/**
 * Why a start from the map did not happen, in the UI's language. Main's and the worker's English
 * `message` stays for run records and logs; it is shown only for a code this build does not know.
 * A preflight with findings lists them below this line (`agentProfilePreflightText`).
 */
export function profileStartFailureText(
  answer: ProfileStartFailure,
  texts: ProfileStartFailureTexts
): string {
  switch (answer.code) {
    case 'no_workspace':
    case 'unknown':
    case 'stale':
    case 'host_unsupported':
    case 'account_unsupported':
      return texts.refused[answer.code]
    case 'agent_unsupported':
      return texts.agentUnsupported
    case 'id_invalid':
      return texts.idInvalid
    case 'preflight_failed':
      return texts.preflightFailed
    case 'launch_failed':
      return answer.message ? texts.launchFailed(answer.message) : texts.runtime.failed
    case 'workspace_changed':
      return texts.workspaceChanged
    case 'start_in_progress':
      return texts.inProgress
    case 'runtime_failed':
      return texts.runtime[answer.error.kind]
    default:
      return unknownCodeText(answer, texts)
  }
}

// Why: a newer main may send a code this panel does not know yet; its own words beat none.
function unknownCodeText(answer: unknown, texts: ProfileStartFailureTexts): string {
  const message =
    typeof answer === 'object' && answer !== null && 'message' in answer
      ? answer.message
      : undefined
  return typeof message === 'string' && message ? message : texts.runtime.failed
}
