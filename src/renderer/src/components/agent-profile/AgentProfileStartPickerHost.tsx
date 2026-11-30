import { AgentProfileStartPicker } from './AgentProfileStartPicker'
import { useAgentProfileStartPickerRequest } from './profile-start-picker-request'

/** Mounted once at the app root; shows the picker while a menu launch waits for the profile choice. */
export function AgentProfileStartPickerHost(): React.JSX.Element | null {
  const request = useAgentProfileStartPickerRequest()
  return request ? <AgentProfileStartPicker key={request.worktreeId} request={request} /> : null
}
