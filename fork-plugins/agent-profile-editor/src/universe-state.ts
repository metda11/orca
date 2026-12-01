import { atom } from './orca-api'
import type { EditorFailure } from '../../../src/shared/agent-profile/editor/editor-failure'
import type {
  UniversePreflightAnswer,
  UniverseStartAnswer
} from '../../../src/shared/agent-profile/universe/universe-answers'
import type { UniverseView } from '../../../src/shared/agent-profile/universe/universe-view'

export type UniverseLoad =
  | { status: 'loading' }
  | { status: 'failed'; error: EditorFailure }
  | { status: 'ready'; view: UniverseView }

export type UniverseStart =
  | { status: 'idle' }
  | { status: 'starting'; profileId: string }
  | { status: 'started'; profileId: string }
  | { status: 'failed'; profileId: string; answer: Extract<UniverseStartAnswer, { ok: false }> }

/** The preflight of the profile whose card is open; an answer for another profile is not shown. */
export type UniversePreflight =
  | { status: 'idle' }
  | { status: 'checking'; profileId: string }
  | { status: 'done'; profileId: string; answer: UniversePreflightAnswer }

export const universeLoad = atom<UniverseLoad>('universe.load', { status: 'loading' })
/** The profile whose card is open; null shows the map. */
export const selectedProfileId = atom<string | null>('universe.selected', null)
export const universeStart = atom<UniverseStart>('universe.start', { status: 'idle' })
export const universePreflight = atom<UniversePreflight>('universe.preflight', { status: 'idle' })
/** Set after "Open in editor"; `opened: false` means the panel could not be shown, so the card says where to go. */
export const editorHint = atom<{ profileId: string; opened: boolean } | null>(
  'universe.editorHint',
  null
)
