import type { AgentProfilePreflightFinding } from '../agent-profile-preflight'
import type { ProfileStartRefusal } from './profile-start-decision'

/** Why a start from the map did not happen. `message` is main's own wording. */
export type ProfileStartFailureCode =
  | ProfileStartRefusal
  | 'agent_unsupported'
  | 'id_invalid'
  | 'preflight_failed'
  | 'launch_failed'

export type ProfileStartAnswer =
  | { ok: true }
  | {
      ok: false
      code: ProfileStartFailureCode
      message: string
      /** Only with `preflight_failed`: what is wrong with the profile on this machine. */
      findings?: AgentProfilePreflightFinding[]
    }
