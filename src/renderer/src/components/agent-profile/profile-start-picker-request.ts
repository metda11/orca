import { useSyncExternalStore } from 'react'

export type AgentProfileStartRequest = {
  worktreeId: string
  /** The workspace's folder, for the preflight and the plugin read; null when it has none. */
  cwd: string | null
  /** The launch focuses its own terminal (the floating workspace's), so the picker leaves focus alone. */
  focusesItself?: true
  /** Starts the agent with the chosen profile (null: none). False means the start did not happen. */
  start: (profileId: string | null) => boolean | Promise<boolean>
}

let current: AgentProfileStartRequest | null = null
const listeners = new Set<() => void>()

function publish(next: AgentProfileStartRequest | null): void {
  current = next
  listeners.forEach((listener) => listener())
}

export function openAgentProfileStartPicker(request: AgentProfileStartRequest): void {
  publish(request)
}

export function closeAgentProfileStartPicker(): void {
  publish(null)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAgentProfileStartPickerRequest(): AgentProfileStartRequest | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  )
}
