import { describe, expect, it } from 'vitest'
import { findProfileEditorPanelTabKey } from './profile-editor-panel-link'

const panel = (pluginKey: string, id = 'editor') => ({
  pluginKey,
  id,
  tabKey: `plugin:${pluginKey}/${id}` as const
})

describe('findProfileEditorPanelTabKey', () => {
  it('finds the editor plugin from a folder and from any publisher', () => {
    expect(findProfileEditorPanelTabKey([panel('local.agent-profile-editor')])).toBe(
      'plugin:local.agent-profile-editor/editor'
    )
    expect(findProfileEditorPanelTabKey([panel('innonav.agent-profile-editor')])).toBe(
      'plugin:innonav.agent-profile-editor/editor'
    )
  })

  it('finds nothing without the plugin, without its panel, or for a plugin with a similar id', () => {
    expect(findProfileEditorPanelTabKey([])).toBeNull()
    expect(findProfileEditorPanelTabKey([panel('local.agent-profile-editor', 'other')])).toBeNull()
    expect(findProfileEditorPanelTabKey([panel('local.my-agent-profile-editor')])).toBeNull()
    expect(findProfileEditorPanelTabKey([panel('local.agent-profile-editor-pro')])).toBeNull()
    expect(findProfileEditorPanelTabKey([panel('local.hello')])).toBeNull()
  })
})
