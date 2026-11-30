import type { AgentProfileOrigin } from '../agent-profile-catalog'
import type { AgentProfileEditability } from './agent-profile-editor-types'

/** Central and default profiles and anything routed through a managed account are copied, never edited. */
export function agentProfileEditability(entry: {
  origin: AgentProfileOrigin
  profile: { accountId?: string }
}): AgentProfileEditability {
  if (entry.origin === 'central') {
    return { kind: 'copy-only', reason: 'central' }
  }
  if (entry.origin === 'default') {
    return { kind: 'copy-only', reason: 'default' }
  }
  if (entry.profile.accountId !== undefined) {
    return { kind: 'copy-only', reason: 'account' }
  }
  return { kind: 'editable' }
}
