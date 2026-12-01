import { defineFixture } from '../../../component-fixtures/component-fixture'
import { DEFAULT_TERMINAL_THEMES } from '../../../../../shared/terminal-themes/defaults'
import { PROFILE_CHIP_PANE_ATTRIBUTE, TerminalPaneProfileChip } from './TerminalPaneProfileChip'

const PANE_LINES = [
  'PS C:\\Users\\dev\\repo> claude',
  '╭───────────────────────────────────────╮',
  '│ ✻ Welcome to Claude Code              │',
  '╰───────────────────────────────────────╯',
  '> '
]

/** A pane as the app lays it out: terminal grid in `.pane`, header with the chip in the overlay layer. */
function ProfilePane({
  terminalTheme,
  profileName = 'Plan only'
}: {
  terminalTheme: keyof typeof DEFAULT_TERMINAL_THEMES
  profileName?: string
}): React.JSX.Element {
  const theme = DEFAULT_TERMINAL_THEMES[terminalTheme]
  const paneProps = { [PROFILE_CHIP_PANE_ATTRIBUTE]: '' }
  return (
    <div className="relative">
      <div
        className="pane relative h-32 overflow-hidden"
        {...paneProps}
        style={{ backgroundColor: theme.background }}
      >
        <div
          className="xterm-container font-mono text-xs leading-5"
          style={{ color: theme.foreground }}
        >
          {PANE_LINES.map((line) => (
            <div key={line} className="whitespace-pre">
              {line}
            </div>
          ))}
        </div>
      </div>
      <div
        className="pane-title-overlay-layer"
        data-pane-title-surface={terminalTheme.includes('Light') ? 'light' : 'dark'}
        style={{ ['--orca-pane-title-bg' as string]: theme.background }}
      >
        <div className="pane-title-bar" data-chromeless="">
          <TerminalPaneProfileChip profileId="plan-only" profileName={profileName} />
        </div>
      </div>
    </div>
  )
}

export const chipDarkTerminal = defineFixture({
  width: 560,
  render: () => <ProfilePane terminalTheme="Ghostty Default Style Dark" />
})

export const chipLightTerminal = defineFixture({
  width: 560,
  render: () => <ProfilePane terminalTheme="Builtin Tango Light" />
})

export const chipNarrowLongName = defineFixture({
  width: 240,
  render: () => (
    <ProfilePane
      terminalTheme="Ghostty Default Style Dark"
      profileName="Review with every plugin and MCP server enabled"
    />
  )
})
