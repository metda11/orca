import { profileWeightsTarget } from '../editor/agent-profile-weights-target'

/** Where a workspace runs, as far as a profile start cares: only `local` can carry the profile files. */
export type ProfileHost = 'none' | 'local' | 'ssh' | 'runtime' | 'wsl'

/** Same host rules as the weights target, so the map and the start never disagree about a workspace. */
export function classifyProfileHost(
  workspace: { path: string; hostId: string | null } | null
): ProfileHost {
  const target = profileWeightsTarget(workspace)
  if (!('scope' in target)) {
    return 'local'
  }
  return target.reason === 'no-workspace' ? 'none' : target.reason
}
