import type { AgentProfileCatalog } from '../../../../../../shared/agent-profile/agent-profile-catalog'
import type { ClaudeAgentProfile } from '../../../../../../shared/agent-profile/agent-profile-types'

let effectiveProfiles: ClaudeAgentProfile[] | null = null

/** Take over a catalog some other surface already fetched, so planning sees what the user just saw. */
export function rememberEffectiveAgentProfiles(catalog: AgentProfileCatalog): void {
  effectiveProfiles = catalog.entries.map((entry) => entry.profile)
}

/** Planning is synchronous, so central and default profiles are fetched ahead of time. */
export async function refreshEffectiveAgentProfiles(): Promise<void> {
  try {
    rememberEffectiveAgentProfiles(await window.api.app.getAgentProfileCatalog())
  } catch {
    // Keep the last good list; main re-resolves the profile at spawn time anyway.
  }
}

/** The list a start can name: central profiles included. Falls back to settings before the first fetch. */
export function readEffectiveAgentProfiles(
  settingsProfiles: ClaudeAgentProfile[] | undefined
): ClaudeAgentProfile[] | undefined {
  return effectiveProfiles ?? settingsProfiles
}

/** Settings as the startup planner should see them for a profile start. */
export function withEffectiveAgentProfiles<T extends { agentProfiles?: ClaudeAgentProfile[] }>(
  settings: T
): T {
  return { ...settings, agentProfiles: readEffectiveAgentProfiles(settings.agentProfiles) }
}
