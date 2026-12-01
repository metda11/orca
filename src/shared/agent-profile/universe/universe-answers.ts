import type { EditorFailure } from '../editor/editor-failure'
import type { ProfilePreflightAnswer } from './profile-preflight-answer'
import type { ProfileStartAnswer } from './profile-start-answer'
import type { UniverseView } from './universe-view'

export type UniverseReadAnswer =
  | { ok: true; view: UniverseView }
  | { ok: false; error: EditorFailure }

/** The profile the person pressed Start on, and the map it came from. */
export type UniverseStartRequest = {
  profileId: string
  /** The digest the map showed for that profile. */
  expectedDigest: string
  /** `UniverseWorkspace.fingerprint` of the map; a start from another focused workspace is refused. */
  fingerprint: string
}

/** Main's answer, or one the worker gives before or instead of asking main. */
export type UniverseStartAnswer =
  | ProfileStartAnswer
  | { ok: false; code: 'workspace_changed' | 'start_in_progress'; message: string }
  | { ok: false; code: 'runtime_failed'; message: string; error: EditorFailure }

/** The card's preflight question: which profile, asked from which map. */
export type UniversePreflightRequest = {
  profileId: string
  fingerprint: string
}

/**
 * Main's preview, or why there is none. `unavailable` (older main, runtime down) leaves Start open:
 * the start runs the same check and refuses then.
 */
export type UniversePreflightAnswer =
  | ProfilePreflightAnswer
  | { status: 'skipped'; reason: 'workspace_changed' }
  | { status: 'unavailable'; error: EditorFailure }

export type UniverseOpenEditorAnswer = {
  ok: true
  /** False when the editor's panel could not be shown (plugin not running, no window). */
  opened: boolean
}
