import { useSyncExternalStore } from 'react'

// Why browser storage: a per-machine convenience of this renderer, not a setting other clients share.
const STORAGE_KEY = 'orca.fork.agentProfile.askOnQuickStart'

const listeners = new Set<() => void>()

/** Whether a keyboard-shortcut or floating-button start of Claude asks for a profile; asks unless switched off. */
export function readAskOnQuickStart(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function writeAskOnQuickStart(ask: boolean): void {
  try {
    if (ask) {
      globalThis.localStorage?.removeItem(STORAGE_KEY)
    } else {
      globalThis.localStorage?.setItem(STORAGE_KEY, 'off')
    }
  } catch {
    // Without storage the choice lasts as long as nothing reads it again; the picker keeps asking.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAskOnQuickStart(): boolean {
  return useSyncExternalStore(subscribe, readAskOnQuickStart, () => true)
}
