export const PROFILE_EDITOR_PLUGIN_ID = 'agent-profile-editor'
export const PROFILE_EDITOR_PANEL_ID = 'editor'

type PanelRef = { pluginKey: string; id: string; tabKey: `plugin:${string}` }

/**
 * The sidebar tab of the Agent Profile Editor plugin, whoever installed it: its key is
 * `<publisher>.agent-profile-editor` (`local.` for a folder). A plugin that merely ends in the
 * same words has another id and does not match.
 */
export function findProfileEditorPanelTabKey(
  panels: readonly PanelRef[]
): `plugin:${string}` | null {
  const match = panels.find((panel) => {
    const parts = panel.pluginKey.split('.')
    return (
      parts.length === 2 &&
      parts[0] !== '' &&
      parts[1] === PROFILE_EDITOR_PLUGIN_ID &&
      panel.id === PROFILE_EDITOR_PANEL_ID
    )
  })
  return match?.tabKey ?? null
}
