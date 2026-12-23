// @vitest-environment happy-dom
import { act } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import deCatalog from '@/i18n/locales/de.json'
import { i18n } from '@/i18n/i18n'
import { TranslationScopeProvider } from '@/i18n/translation-scope-provider'
import type {
  AgentProfileCardModel,
  AgentProfileCardPlugin
} from '../../../../shared/agent-profile/agent-profile-card'
import type { ProfileContextWeight } from '../../../../shared/agent-profile/profile-context-weight'
import { AgentProfileCard } from './AgentProfileCard'
import { AgentProfileStartList } from './AgentProfileStartList'

// The real German catalog, so the test pins the copy the picker shows (#111), not a sentinel.
beforeAll(() => {
  i18n.addResourceBundle('de', 'translation', deCatalog, true, true)
})

afterAll(() => {
  i18n.removeResourceBundle('de', 'translation')
})

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('en')
  vi.unstubAllGlobals()
})

async function inLanguage(language: 'en' | 'de', node: React.ReactNode): Promise<void> {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  await act(async () => {
    await i18n.changeLanguage(language)
  })
  render(<TranslationScopeProvider>{node}</TranslationScopeProvider>)
}

function plugin(skills: number, agents: number, commands: number): AgentProfileCardPlugin {
  return {
    id: 'inno-core@synced',
    name: 'inno-core',
    skills,
    agents,
    commands,
    tokens: 900
  }
}

function weight(overrides: Partial<ProfileContextWeight> = {}): ProfileContextWeight {
  return {
    measured: { tokens: 24637, plugins: [] },
    estimated: {
      tokens: 24000,
      mcpServers: [{ name: 'repo-index', source: 'profile', tokens: 24000 }]
    },
    pending: [],
    unknownPlugins: [],
    unmeasuredPluginDirs: 0,
    ...overrides
  }
}

function model(overrides: Partial<AgentProfileCardModel> = {}): AgentProfileCardModel {
  return {
    name: 'Review',
    origin: 'local',
    brings: {
      plugins: [plugin(3, 0, 1)],
      pluginDirs: 0,
      mcpServers: [],
      model: null,
      hasAppendSystemPrompt: false
    },
    switchesOff: { plugins: [], mcp: [], tools: [] },
    weight: weight(),
    permissions: { mode: null, allowedTools: [], disallowedTools: [] },
    unknownPlugins: [],
    ...overrides
  }
}

const withBrings = (brings: Partial<AgentProfileCardModel['brings']>): AgentProfileCardModel =>
  model({ brings: { ...model().brings, ...brings } })

const card = (cardModel: AgentProfileCardModel): React.JSX.Element => (
  <AgentProfileCard model={cardModel} weightUnavailable={false} />
)

describe('AgentProfileCard plural forms', () => {
  it('counts a plugin’s skills, agents and commands in singular and plural (English)', async () => {
    await inLanguage('en', card(withBrings({ plugins: [plugin(1, 0, 1), plugin(3, 1, 2)] })))
    const lines = screen.getAllByText(/^inno-core: /).map((line) => line.textContent)
    expect(lines).toEqual([
      'inno-core: 1 skill, 0 agents, 1 command',
      'inno-core: 3 skills, 1 agent, 2 commands'
    ])
  })

  it('counts a plugin’s skills, agents and commands in singular and plural (German)', async () => {
    await inLanguage('de', card(withBrings({ plugins: [plugin(3, 0, 1), plugin(1, 1, 2)] })))
    const lines = screen.getAllByText(/^inno-core: /).map((line) => line.textContent)
    expect(lines).toEqual([
      'inno-core: 3 Skills, 0 Agenten, 1 Befehl',
      'inno-core: 1 Skill, 1 Agent, 2 Befehle'
    ])
  })

  it('says one extra plugin folder in the singular', async () => {
    await inLanguage('de', card(withBrings({ pluginDirs: 1 })))
    expect(screen.getByText('1 zusätzlicher Plugin-Ordner (nicht gemessen)')).toBeTruthy()
  })

  it('says one MCP server and one pending plugin in the singular (English)', async () => {
    await inLanguage('en', card(model({ weight: weight({ pending: ['a@m'] }) })))
    expect(
      screen.getByText('Estimated: about 24,000 tokens (1 MCP server, flat guess per server)')
    ).toBeTruthy()
    expect(
      screen.getByText('Measured: at least 24,637 tokens (plugins), 1 still measuring')
    ).toBeTruthy()
  })
})

// Without a mode the start takes Orca's own permission (Full access adds --dangerously-skip-permissions);
// `default` asks (#84). The card must not show the first as the second (#146).
describe('AgentProfileCard permission mode', () => {
  const withMode = (mode: 'default' | null): AgentProfileCardModel =>
    model({ permissions: { mode, allowedTools: [], disallowedTools: [] } })

  it('shows a profile without a mode as Orca’s setting, also next to tool lists', async () => {
    await inLanguage('en', card(withMode(null)))
    expect(screen.getByText('Mode: Orca’s setting')).toBeTruthy()
    expect(screen.queryByText(/default/i)).toBeNull()
    cleanup()
    await inLanguage(
      'de',
      card(model({ permissions: { mode: null, allowedTools: ['Read'], disallowedTools: [] } }))
    )
    expect(screen.getByText('Modus: Orca-Einstellung')).toBeTruthy()
  })

  it('keeps an explicit default mode as default', async () => {
    await inLanguage('en', card(withMode('default')))
    expect(screen.getByText('Mode: default')).toBeTruthy()
    expect(screen.queryByText(/Orca/)).toBeNull()
    cleanup()
    await inLanguage('de', card(withMode('default')))
    expect(screen.getByText('Modus: default')).toBeTruthy()
    expect(screen.queryByText(/Orca/)).toBeNull()
  })
})

describe('AgentProfileCard numbers in the UI language', () => {
  it('groups token counts the German way, like the editor and map panels', async () => {
    await inLanguage('de', card(model()))
    expect(screen.getByText('Gemessen: 24.637 Token (Plugins)')).toBeTruthy()
    expect(
      screen.getByText('Geschätzt: etwa 24.000 Token (1 MCP-Server, Pauschalwert je Server)')
    ).toBeTruthy()
  })

  it('keeps the German singular verb while a plugin is still measuring', async () => {
    await inLanguage('de', card(model({ weight: weight({ pending: ['a@m'] }) })))
    expect(
      screen.getByText('Gemessen: mindestens 24.637 Token (Plugins), 1 wird noch gemessen')
    ).toBeTruthy()
  })
})

describe('AgentProfileStartList row weight', () => {
  it('shows the row weight with the German thousands separator', async () => {
    await inLanguage(
      'de',
      <AgentProfileStartList
        entries={[]}
        selectedId={null}
        weightOf={() => ({ kind: 'tokens', tokens: 24637, atLeast: false })}
        refusalOf={() => null}
        onSelect={() => {}}
      />
    )
    const row = screen.getByText('~24.637')
    expect(row.getAttribute('aria-label')).toBe('Kein Profil: ~24.637 Token')
  })
})
