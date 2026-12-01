import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import {
  FIXTURE_CATALOG,
  stubAgentProfileApis,
  type FixtureProfileApis
} from '../../component-fixtures/fixture-agent-profiles'
import { PortalContainerContext } from '../ui/portal-container-context'
import { AgentProfileStartPicker } from './AgentProfileStartPicker'

const REQUEST = { worktreeId: 'wt-1', cwd: '/work/orca', start: () => true }

// The dialog is sized from the viewport, so a transformed box stands in for the window.
function Stage(): React.JSX.Element {
  const [box, setBox] = useState<HTMLElement | null>(null)
  return (
    <div
      ref={setBox}
      className="relative h-[560px] w-[860px] translate-x-0 bg-background [&_[data-slot=dialog-content]]:w-[calc(100%-2rem)]"
    >
      {box ? (
        <PortalContainerContext.Provider value={box}>
          <AgentProfileStartPicker request={REQUEST} />
        </PortalContainerContext.Provider>
      ) : null}
    </div>
  )
}

const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function pickerFixture(apis: FixtureProfileApis, selectId?: string) {
  return defineFixture({
    width: 860,
    setup: () => stubAgentProfileApis(apis),
    render: () => <Stage />,
    interact: async () => {
      await settle(150)
      if (selectId) {
        document.querySelector<HTMLElement>(`[data-profile-row="${selectId}"]`)?.click()
        await settle(150)
      }
    }
  })
}

/** Opens on "No profile": Enter starts as before. */
export const noProfile = pickerFixture({})

export const withProfiles = pickerFixture({}, 'orca-plan')

/** A strict MCP scope switches plugins and servers off; the plugin Not installed is called out. */
export const centralProfile = pickerFixture({}, 'team-lean')

export const measuring = pickerFixture({ weights: 'measuring' }, 'scratch')

export const weightUnavailable = pickerFixture({ weights: 'fail' }, 'scratch')

/** A blocking finding is listed in the picker and Start is off. */
export const preflightError = pickerFixture(
  {
    preflight: {
      'team-lean': [
        {
          code: 'plugin_missing',
          severity: 'error',
          subject: 'missing@market',
          message: 'Plugin missing@market is not installed here.'
        },
        {
          code: 'mcp_env_unset',
          severity: 'warning',
          subject: 'DOCS_TOKEN',
          params: { server: 'docs' },
          message: "MCP server docs reads DOCS_TOKEN, which is not set in Orca's environment."
        }
      ]
    }
  },
  'team-lean'
)

/** The check could not run: Start stays open and says Orca checks again. */
export const preflightUnchecked = pickerFixture({ preflight: 'fail' }, 'scratch')

/** A profile with a Claude account is listed but cannot start; the reason shows on its row. */
export const refusedAccountProfile = pickerFixture({}, 'orca-review')

export const catalogFailed = pickerFixture({ catalog: 'fail' })

export const centralOnly = pickerFixture({
  catalog: {
    warnings: [],
    entries: FIXTURE_CATALOG.entries.filter((e) => e.origin === 'central')
  }
})
