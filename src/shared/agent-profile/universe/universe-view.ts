import type { AgentProfileCatalogWarning } from '../agent-profile-catalog'
import type {
  AgentProfileEditorCatalog,
  ProfileWeightReading
} from '../editor/agent-profile-editor-types'
import type { EditorFailure } from '../editor/editor-failure'
import type { ProfileWeightsTarget } from '../editor/agent-profile-weights-target'
import { classifyProfileHost, type ProfileHost } from './profile-host'
import { buildProfileUniverse, type ProfileUniverse } from './profile-universe'

/** What the worker read for the weights: the editor's own answer, so both panels weigh the same way. */
export type UniverseWeightsInput =
  | { status: 'ready'; reading: ProfileWeightReading; target: ProfileWeightsTarget }
  | { status: 'unavailable'; error: EditorFailure; target: ProfileWeightsTarget }

/** How far the numbers on the map can be trusted, so the panel can say why they are missing or partial. */
export type UniverseWeightsNote =
  | { status: 'workspace' }
  | { status: 'account-only'; reason: 'ssh' | 'runtime' | 'wsl' | 'no-workspace' }
  | { status: 'unavailable'; error: EditorFailure }

export type UniverseWorkspace = {
  /** The focused workspace's name; the panel never gets its id. */
  label: string | null
  /** Stands for the id: the start must come from the workspace the map was drawn for. */
  fingerprint: string | null
  host: ProfileHost
}

export type UniverseView = {
  universe: ProfileUniverse
  weights: UniverseWeightsNote
  workspace: UniverseWorkspace
  /** Problems reading the central profile folder; a profile missing from the map may be the reason. */
  warnings: AgentProfileCatalogWarning[]
}

function weightsNote(weights: UniverseWeightsInput): UniverseWeightsNote {
  if (weights.status === 'unavailable') {
    return { status: 'unavailable', error: weights.error }
  }
  return 'scope' in weights.target
    ? { status: 'account-only', reason: weights.target.reason }
    : { status: 'workspace' }
}

/** Everything the map panel draws, from what the editor's requests already return. */
export function buildUniverseView(args: {
  catalog: AgentProfileEditorCatalog
  weights: UniverseWeightsInput
  workspace: { id: string; name: string; path: string; hostId: string | null } | null
  /** The worker's fingerprint of `workspace.id`; null without a workspace. */
  fingerprint: string | null
}): UniverseView {
  const { catalog, weights, workspace } = args
  return {
    universe: buildProfileUniverse({
      entries: catalog.entries,
      reading: weights.status === 'ready' ? weights.reading : null
    }),
    weights: weightsNote(weights),
    workspace: {
      label: workspace?.name ?? null,
      fingerprint: workspace ? args.fingerprint : null,
      host: classifyProfileHost(workspace)
    },
    warnings: catalog.warnings ?? []
  }
}
