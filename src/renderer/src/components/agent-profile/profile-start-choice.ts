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
      openAgentProfileStartPicker({
        worktreeId,
        cwd: store.getKnownWorktreeById?.(worktreeId)?.path ?? null,
        start: (profileId) => {
          if (profileId === null) {
            return runLaunch(row, draft, pickerEntry)
          }
          const { result, consumed } = withPickedAgentProfile(profileId, () =>
            runLaunch(row, draft, pickerEntry)
          )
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
      return true
    },
    [runLaunch, worktreeId, prompt, disabled]
  )
}
