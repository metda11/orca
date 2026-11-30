import type { ClaudeAgentProfile } from './agent-profile-types'

/**
 * Templates shipped with Orca. Each is copied once into the user's profiles; changing a template here
 * marks untouched copies as outdated instead of rewriting them.
 */
export const DEFAULT_AGENT_PROFILES: readonly ClaudeAgentProfile[] = [
  {
    id: 'orca-plan',
    name: 'Plan only',
    group: 'Orca',
    description:
      'Plans a change without editing: Claude starts in plan mode and asks before it acts.',
    permissionsNote: 'Plan mode: no edits or commands until you approve the plan.',
    permissionMode: 'plan'
  },
  {
    id: 'orca-review',
    name: 'Review (no edits)',
    group: 'Orca',
    description: "Reviews code without editing files through Claude's edit tools.",
    permissionsNote:
      'Edit, Write and NotebookEdit are blocked; shell commands can still change files.',
    disallowedTools: ['Edit', 'Write', 'NotebookEdit']
  }
]
