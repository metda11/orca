import { useAppStore } from '@/store/index'
import { agentPickerFreshLaunchInputs } from '../../../../shared/agent-launch/picker/agent-launch-picker'
import { statedPermissionMode } from '../../../../shared/agent-profile/claude-profile-launch-args'
import { readEffectiveAgentProfiles } from '@/lib/agent-session/launch/profile/effective-agent-profiles'
import { peekPickedAgentProfileId } from './profile-start-scope'

/** True when the profile picked in the scope states a permission mode, so it replaces Orca's own (#84). */
function pickedProfileReplacesOrcaPermission(): boolean {
  const id = peekPickedAgentProfileId()
  if (!id) {
    return false
  }
  const profiles = readEffectiveAgentProfiles(useAppStore.getState().settings?.agentProfiles)
  const profile = profiles?.find((entry) => entry.id === id)
  return profile !== undefined && statedPermissionMode(profile) !== undefined
}

/**
 * `agentPickerFreshLaunchInputs` for the menu launch, with the profile picked in the scope. Why: with
 * edited Arguments the picker puts Orca's permission (Settings or this start's pick) in front of them,
 * and the plan takes explicit args as they are, so the drop-in's "own" never reaches that flag. A
 * profile that states a permission mode replaces Orca's (#84), so its start gets the Arguments as
 * typed; a permission picked for this start stays in `sessionOptions` and yields to the profile's flag.
 */
export function agentPickerLaunchInputsForPickedProfile(
  ...args: Parameters<typeof agentPickerFreshLaunchInputs>
): ReturnType<typeof agentPickerFreshLaunchInputs> {
  const inputs = agentPickerFreshLaunchInputs(...args)
  if (inputs.agentArgs === undefined || !pickedProfileReplacesOrcaPermission()) {
    return inputs
  }
  // The picker passes `draft.arguments` as the launch's args, behind Orca's permission when it adds one.
  const [draft] = args
  return { ...inputs, agentArgs: draft.arguments ?? null }
}
