import type { AutomationUsageClient } from '../../shared/backend/backend-service-contract'
import type { Automation } from '../../shared/automations/automation-definition'
import type { PublishAutomationsChanged } from '../../shared/remote-runtime/session-graph/runtime-client-events'
import type * as Launch from './launch/automation-launch'
import type { AutomationRunTerminalObserver } from './observation/run-completion-watcher'
import type { RunTerminalRetention } from './terminal-retention/run-terminal-retention'
import type { AutomationService } from './automation-service'
import type { AutomationUsageLimitHold } from './dispatch/automation-dispatch-holds'

export type AutomationServiceOptions = {
  tickMs?: number
  claudeUsage?: AutomationUsageClient
  codexUsage?: AutomationUsageClient
  allowRemoteHostScheduling?: boolean
  terminalLauncher?: Launch.AutomationTerminalLauncher
  botDispatcher?: Launch.AutomationBotLauncher
  onRunRefused?: (automation: Automation, error: string) => void
  /** A run that never started its agent: a launch step timed out or a restart stranded it. One
   *  notice per automation, so repeated failures update it instead of stacking. */
  onRunNotLaunched?: (automation: Automation) => void
  chatDispatcher?: Launch.AutomationLauncher
  terminalObserver?: AutomationRunTerminalObserver
  isHostQuitting?: () => boolean
  onAutomationsChanged?: PublishAutomationsChanged
  /** Fork (#38): the time the agent's account resets when its usage limit is used up; null when it may start. */
  usageLimitHoldUntil?: AutomationUsageLimitHold
  runTerminalRetention?: (service: AutomationService) => RunTerminalRetention
}
