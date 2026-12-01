import { useCallback } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import type {
  AgentPickerDraft,
  AgentPickerEntry
} from '../../../../shared/agent-launch/picker/agent-launch-picker'
import type { NewTabAgentMenuRow } from '../../../../shared/agent-launch/picker/agent-launch-picker-rows'
import { isLocalExecutionHost } from '../../../../shared/execution-host/execution-host'
import { shouldOfferAgentProfilePicker } from '../../../../shared/agent-profile/agent-profile-start-rule'
import { resolveAgentLaunchExecutionContext } from '@/lib/agent-session/launch/new-tab/launch-agent-execution-context'
import { agentProfileHostIsLocal } from '@/lib/agent-session/launch/new-tab/launch-agent-tab-profile'
import { readAgentProfileRoot } from '@/lib/agent-session/launch/profile/agent-profile-root'
import { translate } from '@/i18n/i18n'
import { openAgentProfileStartPicker } from './profile-start-picker-request'
import { withPickedAgentProfile } from './profile-start-scope'

/**
 * Opens the picker for a launch that builds its arguments synchronously and reads the choice with
 * `pickedProfileLaunchArgs()`. "No profile" runs the launch unchanged; a picked profile that the launch
 * did not take is reported, since Claude then started without it.
 */
export function askForProfileThenStart(
  launch: () => boolean | Promise<boolean>,
  target: { worktreeId: string; focusesItself?: true }
): void {
  const { worktreeId } = target
  openAgentProfileStartPicker({
    worktreeId,
    cwd: useAppStore.getState().getKnownWorktreeById?.(worktreeId)?.path ?? null,
    ...(target.focusesItself ? { focusesItself: true as const } : {}),
    start: (profileId) => {
      if (profileId === null) {
        return launch()
      }
      const { result, consumed } = withPickedAgentProfile(profileId, launch)
      if (result !== false && !consumed) {
        toast.warning(
          translate(
            'agentProfile.startPicker.notApplied',
            'Claude started without the chosen profile.'
          )
        )
      }
      return result
    }
  })
}

type MenuLaunch = (
  row: NewTabAgentMenuRow,
  draft?: AgentPickerDraft,
  pickerEntry?: AgentPickerEntry
) => boolean | Promise<boolean>

/**
 * Wraps the menu launch: a plain local Claude terminal start first asks which profile to use. The
 * picker starts the same launch later, with the chosen profile in scope; everything a profile cannot
 * carry starts as before.
 */
export function useProfileStartChoice(
  runLaunch: MenuLaunch,
  context: { worktreeId: string; prompt: string | undefined; disabled: boolean | undefined }
): MenuLaunch {
  const { worktreeId, prompt, disabled } = context
  return useCallback(
    (row, draft, pickerEntry) => {
      if (row.agent !== 'claude') {
        return runLaunch(row, draft, pickerEntry)
      }
      const store = useAppStore.getState()
      const execution = resolveAgentLaunchExecutionContext(store, { worktreeId })
      const offer =
        !('unavailable' in execution) &&
        shouldOfferAgentProfilePicker({
          row,
          prompt: prompt ?? (draft?.prompt || undefined),
          disabled,
          executionHostIsLocal: !row.executionHostId || isLocalExecutionHost(row.executionHostId),
          hostIsLocal: agentProfileHostIsLocal(store, worktreeId, execution.isRemote),
          profileRootSet: readAgentProfileRoot() !== null
        })
      if (!offer) {
        return runLaunch(row, draft, pickerEntry)
      }
      askForProfileThenStart(() => runLaunch(row, draft, pickerEntry), { worktreeId })
      return true
    },
    [runLaunch, worktreeId, prompt, disabled]
  )
}
