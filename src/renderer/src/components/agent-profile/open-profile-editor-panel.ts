import { useAppStore } from '@/store/index'
import {
  collectActivePluginPanels,
  usePluginPanelsStore
} from '@/store/plugins/catalog/plugin-contribution-catalog'
import { findProfileEditorPanelTabKey } from './profile-editor-panel-link'

/** The editor plugin's tab, and whether the plugin list has been read yet (so "missing" is not guessed early). */
export function useProfileEditorPanelTab(): { tabKey: `plugin:${string}` | null; loaded: boolean } {
  const tabKey = usePluginPanelsStore((state) =>
    findProfileEditorPanelTabKey(collectActivePluginPanels(state.plugins))
  )
  const loaded = usePluginPanelsStore((state) => state.fetchStatus === 'ready')
  return { tabKey, loaded }
}

/** Shows the editor in the right sidebar, as the plugin view request does; false when the plugin is not loaded. */
export async function openProfileEditorPanel(): Promise<boolean> {
  await usePluginPanelsStore.getState().fetchPlugins()
  const tabKey = findProfileEditorPanelTabKey(
    collectActivePluginPanels(usePluginPanelsStore.getState().plugins)
  )
  if (!tabKey) {
    return false
  }
  const state = useAppStore.getState()
  state.setRightSidebarTab(tabKey)
  state.setRightSidebarOpen(true)
  return true
}
