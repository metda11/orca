import { describe, expect, it, vi } from 'vitest'
import type { ClaudeAgentProfile } from '../../../../shared/agent-profile/agent-profile-types'
import type { AgentStartupSettings } from '../../../../shared/agent-launch/startup/agent-startup-plan-inputs'

const hoisted = vi.hoisted(() => ({
  settings: {} as { agentProfiles?: ClaudeAgentProfile[] }
}))

vi.mock('@/store/index', () => ({
  useAppStore: { getState: () => ({ settings: hoisted.settings }) }
}))

import { agentPickerChoiceSeeds } from '../../../../shared/agent-launch/picker/agent-launch-picker-defaults'
import {
  agentPickerDraft,
  editAgentPickerArguments,
  editAgentPickerDraft,
  type AgentPickerDraft,
  type AgentPickerEntry
} from '../../../../shared/agent-launch/picker/agent-launch-picker'
import { buildAgentStartupPlan } from '../../../../shared/agent-launch/startup/tui-agent-startup'
import { resolveAgentStartupPlanInputsWithProfile } from '../../../../shared/agent-profile/claude-profile-startup-args'
import { agentPickerLaunchInputsForPickedProfile } from './profile-picker-launch-inputs'
import { pickedProfileLaunchArgs, withPickedAgentProfile } from './profile-start-scope'

const SKIP = '--dangerously-skip-permissions'
const planOnly: ClaudeAgentProfile = { id: 'plan', name: 'Plan only', permissionMode: 'plan' }
const noMode: ClaudeAgentProfile = { id: 'p1', name: 'Review', model: 'opus' }
const profiles = [planOnly, noMode]
const fullAccess: AgentStartupSettings = { agentPermissionDefault: 'full-access' }
const ask: AgentStartupSettings = { agentPermissionDefault: 'ask' }

const typed = (text: string) => (draft: AgentPickerDraft) => editAgentPickerArguments(draft, text)

/**
 * The command a menu start from the picker panel runs: the panel's draft as `runLaunch` turns it into
 * launch inputs (inside the profile scope when a profile was picked), then the launch's startup plan.
 */
function command(
  settings: AgentStartupSettings,
  edit: (draft: AgentPickerDraft) => AgentPickerDraft,
  profileId?: string
): string {
  hoisted.settings = { agentProfiles: profiles }
  const entry: AgentPickerEntry = {
    agent: 'claude',
    label: 'Claude',
    rows: [],
    surfaces: ['terminal'],
    defaultSurface: 'terminal',
    ...agentPickerChoiceSeeds('claude', settings),
    catalog: { origin: 'unknown' }
  }
  const draft = edit(agentPickerDraft(entry, 'terminal'))
  const inputs = () => ({
    ...agentPickerLaunchInputsForPickedProfile(
      draft,
      { surface: 'terminal', executionHostId: undefined },
      entry
    ),
    ...pickedProfileLaunchArgs()
  })
  const launch = profileId ? withPickedAgentProfile(profileId, inputs).result : inputs()
  const plan = buildAgentStartupPlan({
    ...resolveAgentStartupPlanInputsWithProfile({
      agent: 'claude',
      settings,
      platform: 'linux',
      isRemote: false,
      shell: 'posix',
      ...(launch.agentArgs !== undefined ? { agentArgs: launch.agentArgs } : {}),
      ...(launch.sessionOptions ? { sessionOptions: launch.sessionOptions } : {}),
      ...(launch.agentProfileId
        ? { agentProfile: { id: launch.agentProfileId, rootDir: '/d' } }
        : {}),
      agentProfiles: profiles
    }),
    prompt: '',
    allowEmptyPromptLaunch: true
  })
  return plan?.launchCommand ?? ''
}

describe("picker start with edited Arguments and a profile's permission mode (#84)", () => {
  it("drops Orca's permission the picker put in front of the Arguments", () => {
    // Without the fix: claude '--permission-mode' 'plan' '--dangerously-skip-permissions' '--verbose'.
    expect(command(fullAccess, typed('--verbose'), 'plan')).toBe(
      "claude '--permission-mode' 'plan' '--verbose'"
    )
    // With Ask, a second '--permission-mode' 'default' came after the profile's mode.
    expect(command(ask, typed('--verbose'), 'plan')).toBe(
      "claude '--permission-mode' 'plan' '--verbose'"
    )
    expect(command(fullAccess, typed(''), 'plan')).toBe("claude '--permission-mode' 'plan'")
  })

  it('lets a permission picked for this start yield to the profile too', () => {
    const pickAsk = (draft: AgentPickerDraft) =>
      editAgentPickerArguments(editAgentPickerDraft(draft, { permissionMode: 'ask' }), '--verbose')
    expect(command(fullAccess, pickAsk, 'plan')).toBe(
      "claude '--permission-mode' 'plan' '--verbose'"
    )
  })

  it("keeps the user's own permission flag in the Arguments behind the profile", () => {
    expect(command(fullAccess, typed('--permission-mode acceptEdits --verbose'), 'plan')).toBe(
      "claude '--permission-mode' 'plan' '--permission-mode' 'acceptEdits' '--verbose'"
    )
  })

  it("keeps Orca's permission for a profile without a mode and for a start without a profile", () => {
    expect(command(fullAccess, typed('--verbose'))).toBe(`claude '${SKIP}' '--verbose'`)
    expect(command(fullAccess, typed('--verbose'), 'p1')).toContain(`'${SKIP}' '--verbose'`)
    expect(command(ask, typed('--verbose'), 'p1')).toContain(
      "'--permission-mode' 'default' '--verbose'"
    )
  })

  it('leaves untouched Arguments to the launch plan, which already drops the permission', () => {
    expect(command(fullAccess, (draft) => draft, 'plan')).toBe("claude '--permission-mode' 'plan'")
  })
})
