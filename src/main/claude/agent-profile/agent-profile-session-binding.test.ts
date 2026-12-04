import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const bindProfileRunSession = vi.hoisted(() => vi.fn(() => Promise.resolve()))
vi.mock('../../claude-usage/loadout/profile-run-registry', () => ({ bindProfileRunSession }))

import { installProfileRunSessionBinding } from './agent-profile-session-binding'

type Status = {
  paneKey: string
  providerSession?: { id: string }
  receivedAt: number
  evidenceObservedAt?: number
}

function setup(): { emit: (status: Status) => void } {
  let listener: ((status: Status) => void) | null = null
  installProfileRunSessionBinding(
    {
      subscribeEnrichedStatus: (next) => {
        listener = next
        return () => undefined
      }
    },
    '/user-data'
  )
  return { emit: (status) => listener?.(status) }
}

function locked(): NodeJS.ErrnoException {
  return Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })
}

/** Lets the binding's promise callbacks run. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

const sessionStart = (receivedAt: number): Status => ({
  paneKey: 'tab:a',
  providerSession: { id: 's-1' },
  receivedAt
})

describe('installProfileRunSessionBinding', () => {
  beforeEach(() => {
    bindProfileRunSession.mockReset()
    bindProfileRunSession.mockImplementation(() => Promise.resolve())
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => vi.restoreAllMocks())

  it('binds the first event that names a session, with the evidence clock', () => {
    const { emit } = setup()
    emit({ paneKey: 'tab:a', receivedAt: 10 })
    emit({
      paneKey: 'tab:a',
      providerSession: { id: 's-1' },
      receivedAt: 20,
      evidenceObservedAt: 15
    })
    expect(bindProfileRunSession).toHaveBeenCalledExactlyOnceWith('/user-data', 'tab:a', 's-1', 15)
  })

  it('writes once per pane and session, but again for a new session in the same pane', async () => {
    const { emit } = setup()
    emit({ paneKey: 'tab:a', providerSession: { id: 's-1' }, receivedAt: 1 })
    await settle()
    emit({ paneKey: 'tab:a', providerSession: { id: 's-1' }, receivedAt: 2 })
    emit({ paneKey: 'tab:a', providerSession: { id: 's-2' }, receivedAt: 3 })
    expect(bindProfileRunSession).toHaveBeenCalledTimes(2)
  })

  it('tries again on the next event of the session when the write failed (#164)', async () => {
    const { emit } = setup()
    bindProfileRunSession.mockImplementationOnce(() => Promise.reject(locked()))
    emit(sessionStart(1))
    await settle()
    // Claude sends SessionStart twice; the second one must not be swallowed after a failed write.
    emit(sessionStart(2))
    await settle()
    emit(sessionStart(3))
    await settle()
    expect(bindProfileRunSession).toHaveBeenCalledTimes(2)
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('EPERM'),
      expect.objectContaining({ code: 'EPERM' })
    )
  })

  it('keeps one write per pane and session in flight', async () => {
    const { emit } = setup()
    let finish: () => void = () => undefined
    bindProfileRunSession.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finish = resolve))
    )
    emit(sessionStart(1))
    emit(sessionStart(2))
    finish()
    await settle()
    emit(sessionStart(3))
    expect(bindProfileRunSession).toHaveBeenCalledTimes(1)
  })

  it('stops after three failed writes for the same pane and session', async () => {
    const { emit } = setup()
    bindProfileRunSession.mockImplementation(() => Promise.reject(locked()))
    for (let at = 1; at <= 6; at++) {
      emit(sessionStart(at))
      await settle()
    }
    expect(bindProfileRunSession).toHaveBeenCalledTimes(3)
  })
})
