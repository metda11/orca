import { isSafeAgentProfileId } from '../../../shared/agent-profile/claude-profile-files'

/** A target older than this is not handed out: the editor that should have taken it never came. */
export const PROFILE_EDITOR_TARGET_TTL_MS = 60_000

/**
 * The profile the start picker wants the editor plugin to show. The renderer cannot reach the
 * plugin's worker, so main keeps it until the worker takes it (once) through the runtime RPC.
 */
export function createProfileEditorTargetSlot(now: () => number = Date.now) {
  let waiting: { profileId: string; at: number } | null = null
  return {
    /** False for an id that is not a safe profile id; nothing is kept then. */
    offer(profileId: unknown): boolean {
      if (typeof profileId !== 'string' || !isSafeAgentProfileId(profileId)) {
        return false
      }
      waiting = { profileId, at: now() }
      return true
    },
    take(): { profileId: string | null } {
      const target = waiting
      waiting = null
      if (!target || now() - target.at > PROFILE_EDITOR_TARGET_TTL_MS) {
        return { profileId: null }
      }
      return { profileId: target.profileId }
    }
  }
}

export const profileEditorTarget = createProfileEditorTargetSlot()
