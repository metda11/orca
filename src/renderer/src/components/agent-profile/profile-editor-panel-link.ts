import {
  isProfileEditorPluginKey,
  PROFILE_EDITOR_PANEL_ID
} from '../../../../shared/agent-profile/universe/profile-editor-plugin-key'

type PanelRef = { pluginKey: string; id: string; tabKey: `plugin:${string}` }

/** The sidebar tab of the Agent Profile Editor plugin, whoever installed it. */
export function findProfileEditorPanelTabKey(
  panels: readonly PanelRef[]
): `plugin:${string}` | null {
  const match = panels.find(
    (panel) => isProfileEditorPluginKey(panel.pluginKey) && panel.id === PROFILE_EDITOR_PANEL_ID
  )
  return match?.tabKey ?? null
}
