import { ipcMain } from 'electron'
import type { PluginService } from '../../plugins/plugin-service'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { isProfileEditorPluginKey } from '../../../shared/agent-profile/universe/profile-editor-plugin-key'
import { profileEditorTarget } from '../../claude/agent-profile/profile-editor-target'
import { isFullTrustUIRenderer } from '../ui'
import type { FullTrustRendererSender } from '../renderer-requests/main-renderer-sender-trust'

export const OFFER_PROFILE_EDITOR_TARGET_CHANNEL = 'app:offerProfileEditorTarget'

/** The panel message the editor already listens to: it then asks its worker for the waiting target. */
export const PROFILE_EDITOR_FOCUS_EVENT = 'editor.focusProfile'

type OfferDeps = {
  offer: (profileId: unknown) => boolean
  pluginKeys: () => readonly string[]
  post: (pluginKey: string, event: string, payload: { profileId: string }) => void
}

/**
 * The start picker names the profile the editor should show. Main keeps it for the editor's worker
 * (`claudePlugins.profileEditorTakeTarget`) and nudges an editor panel that is already open.
 */
export function answerOfferProfileEditorTarget(
  sender: FullTrustRendererSender,
  profileId: unknown,
  deps: OfferDeps
): boolean {
  if (!isFullTrustUIRenderer(sender)) {
    throw new Error('Access denied: unauthorized sender')
  }
  if (!deps.offer(profileId) || typeof profileId !== 'string') {
    return false
  }
  for (const key of deps.pluginKeys()) {
    if (isProfileEditorPluginKey(key)) {
      deps.post(key, PROFILE_EDITOR_FOCUS_EVENT, { profileId })
    }
  }
  return true
}

export function registerProfileEditorTargetHandler(
  pluginService: PluginService,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(OFFER_PROFILE_EDITOR_TARGET_CHANNEL, (event, profileId: unknown) =>
    answerOfferProfileEditorTarget(event.sender, profileId, {
      offer: (id) => profileEditorTarget.offer(id),
      pluginKeys: () =>
        pluginService
          .getDiscovered()
          .flatMap((plugin) => (plugin.pluginKey ? [plugin.pluginKey] : [])),
      // Same delivery as the worker's orca.panels.post, so the panel's plugin.on hears it.
      post: (pluginKey, name, payload) =>
        pluginService.panelBridge.onWorkerPost(pluginKey, { event: name, payload })
    })
  )
}
