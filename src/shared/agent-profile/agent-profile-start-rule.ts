import type { NewTabAgentMenuRow } from '../agent-launch/picker/agent-launch-picker-rows'

/** How long Start waits for the preflight of the chosen profile before it goes ahead unchecked. */
export const PREFLIGHT_WAIT_MS = 3000

/**
 * Whether a menu start asks which profile to use. Anything a profile cannot carry (chats, prompts,
 * other agents, other hosts) starts as before, so the picker never offers what would be refused.
 */
export function shouldOfferAgentProfilePicker(args: {
  row: NewTabAgentMenuRow
  prompt: string | undefined
  disabled: boolean | undefined
  /** The row's execution host is this machine (no host id counts as this machine). */
  executionHostIsLocal: boolean
  /** Not remote, WSL or web-hosted. */
  hostIsLocal: boolean
  /** The profile folder is known; without it no profile start can be planned. */
  profileRootSet: boolean
}): boolean {
  const { row } = args
  return (
    row.agent === 'claude' &&
    (row.kind === 'cli' || row.kind === 'terminal') &&
    args.prompt === undefined &&
    !args.disabled &&
    args.executionHostIsLocal &&
    args.hostIsLocal &&
    args.profileRootSet
  )
}

/**
 * Whether a quick start (keyboard shortcut, floating terminal button) asks which profile to use.
 * Such a start names no surface, so it only asks when Claude would open as a terminal anyway (the
 * user prefers the CLI over the chat for Claude); the user can switch quick starts back to plain.
 */
export function shouldOfferQuickStartProfilePicker(args: {
  agent: string
  /** The user's surface choice for this agent is the chat: the start opens a chat, no profile applies. */
  prefersChat: boolean
  /** The user's opt-out: false starts quick starts directly, without a profile. */
  askOnQuickStart: boolean
  /** Not remote, WSL or web-hosted. */
  hostIsLocal: boolean
  profileRootSet: boolean
}): boolean {
  return (
    args.agent === 'claude' &&
    !args.prefersChat &&
    args.askOnQuickStart &&
    args.hostIsLocal &&
    args.profileRootSet
  )
}

export type AgentProfileStartBlock = 'catalog' | 'refused' | 'preflight_failed' | 'checking'

/** Whether Start is open for the chosen row; the measurement of weight never enters this. */
export function agentProfileStartState(args: {
  /** Null is "no profile". */
  selectedId: string | null
  catalogStatus: 'loading' | 'ready' | 'failed'
  preflight:
    | { status: 'checking' | 'done' | 'unchecked'; check?: { canStart: boolean } }
    | undefined
  /** Set when the start plan would refuse this profile. */
  refusal: string | null
  /** Time since the preflight of the chosen profile began. */
  elapsedMs: number
}): { canStart: boolean; reason: AgentProfileStartBlock | null } {
  if (args.selectedId === null) {
    return { canStart: true, reason: null }
  }
  const blocked = (reason: AgentProfileStartBlock) => ({ canStart: false, reason })
  if (args.catalogStatus !== 'ready') {
    return blocked('catalog')
  }
  if (args.refusal !== null) {
    return blocked('refused')
  }
  const { preflight } = args
  if (preflight?.status === 'done' && preflight.check && !preflight.check.canStart) {
    return blocked('preflight_failed')
  }
  if (preflight?.status === 'checking' && args.elapsedMs < PREFLIGHT_WAIT_MS) {
    return blocked('checking')
  }
  return { canStart: true, reason: null }
}
