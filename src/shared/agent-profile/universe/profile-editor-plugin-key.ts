export const PROFILE_EDITOR_PLUGIN_ID = 'agent-profile-editor'
export const PROFILE_EDITOR_PANEL_ID = 'editor'

/**
 * The key of the Agent Profile Editor plugin, whoever installed it: `<publisher>.agent-profile-editor`
 * (`local.` for a folder). A plugin that merely ends in the same words has another id and does not match.
 */
export function isProfileEditorPluginKey(pluginKey: string): boolean {
  const parts = pluginKey.split('.')
  return parts.length === 2 && parts[0] !== '' && parts[1] === PROFILE_EDITOR_PLUGIN_ID
}
