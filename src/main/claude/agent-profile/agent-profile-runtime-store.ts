import type { RuntimeStore } from '../../runtime/construction/runtime-store-contract'
import type { AgentProfileSettingsStore } from './agent-profile-catalog-service'

/**
 * The runtime's store is the app's settings store, but its type only names the settings the
 * runtime reads. Null when this runtime has no writable store (headless fixtures).
 */
export function agentProfileSettingsStoreOf(store: RuntimeStore): AgentProfileSettingsStore | null {
  if (typeof store.updateSettings !== 'function') {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a store with updateSettings is the full Store, whose getSettings returns every GlobalSettings key.
  return store as unknown as AgentProfileSettingsStore
}
