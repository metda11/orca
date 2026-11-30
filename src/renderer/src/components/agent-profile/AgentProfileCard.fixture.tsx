import { defineFixture } from '../../component-fixtures/component-fixture'
import { FIXTURE_CATALOG, FIXTURE_PLUGINS } from '../../component-fixtures/fixture-agent-profiles'
import {
  describeAgentProfile,
  type AgentProfileCardReading
} from '../../../../shared/agent-profile/agent-profile-card'
import { AgentProfileCard } from './AgentProfileCard'

const READING: AgentProfileCardReading = {
  inventory: { plugins: FIXTURE_PLUGINS, workspaceMcpServers: ['repo-index'] },
  measurements: { 'superpowers@market': 1800, 'docs@market': 400, 'org-tools@synced': 150 }
}

const entry = (id: string) => FIXTURE_CATALOG.entries.find((e) => e.profile.id === id) ?? null

function cardFixture(id: string | null, reading: AgentProfileCardReading | null = READING) {
  return defineFixture({
    width: 360,
    render: () => (
      <div className="p-4">
        <AgentProfileCard
          model={describeAgentProfile(id ? entry(id) : null, reading)}
          weightUnavailable={false}
        />
      </div>
    )
  })
}

export const noProfile = cardFixture(null)
export const planOnly = cardFixture('orca-plan')
export const reviewNoEdits = cardFixture('orca-review')
export const strictMcp = cardFixture('team-lean')
/** Before the plugin list loads, the card never claims a profile switches nothing off. */
export const beforeReading = cardFixture('team-lean', null)
