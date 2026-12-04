import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const bindProfileRunSession = vi.hoisted(() => vi.fn(() => Promise.resolve()))
vi.mock('../../claude-usage/loadout/profile-run-registry', () => ({ bindProfileRunSession }))

import {
  BIND_RETRY_DELAY_MS,
  installProfileRunSessionBinding
} from './agent-profile-session-binding'

type Status = {
  paneKey: string
  providerSession?: { id: string }
  receivedAt: number
  evidenceObservedAt?: number
}

function setup(): { emit: (status: Status) => void; stop: () => void } {
  let listener: ((status: Status) => void) | null = null
  const stop = installProfileRunSessionBinding(
    {
      subscribeEnrichedStatus: (next) => {
        listener = next
        return () => undefined
      }
    },
    '/user-data'
  )
  return { emit: (status) => listener?.(status), stop }
}

function locked(): NodeJS.ErrnoException {
  return Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' })
}

/** Lets the binding's promise callbacks run and moves the fake clock on. */
function advance(ms = 0): Promise<void> {
  return vi.advanceTimersByTimeAsync(ms).then(() => undefined)
}

const sessionStart = (receivedAt: number): Status => ({
  paneKey: 'tab:a',
  providerSession: { id: 's-1' },
  receivedAt
})

describe('installProfileRunSessionBinding', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    bindProfileRunSession.mockReset()
    bindProfileRunSession.mockImplementation(() => Promise.resolve())
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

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
    await advance()
    emit({ paneKey: 'tab:a', providerSession: { id: 's-1' }, receivedAt: 2 })
    emit({ paneKey: 'tab:a', providerSession: { id: 's-2' }, receivedAt: 3 })
    await advance(BIND_RETRY_DELAY_MS)
    expect(bindProfileRunSession).toHaveBeenCalledTimes(2)
  })

  it('tries again on its own after a failed write, without a further event (#164)', async () => {
    const { emit } = setup()
    bindProfileRunSession.mockImplementationOnce(() => Promise.reject(locked()))
    // A run without a turn: Claude's SessionStart events, then silence.
    emit(sessionStart(1))
    await advance()
    expect(bindProfileRunSession).toHaveBeenCalledTimes(1)
    await advance(BIND_RETRY_DELAY_MS)
    expect(bindProfileRunSession).toHaveBeenCalledTimes(2)
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('EPERM'),
      expect.objectContaining({ code: 'EPERM' })
    )
  })

  it("retries with the first event's time, so a later event cannot bind a newer run", async () => {
    const { emit } = setup()
    bindProfileRunSession.mockImplementationOnce(() => Promise.reject(locked()))
    emit({ ...sessionStart(20), evidenceObservedAt: 15 })
    await advance()
    // A late event of the same session (e.g. after a new profile start in the pane) is skipped.
    emit(sessionStart(5_000))
    await advance(BIND_RETRY_DELAY_MS)
    expect(bindProfileRunSession.mock.calls).toEqual([
      ['/user-data', 'tab:a', 's-1', 15],
      ['/user-data', 'tab:a', 's-1', 15]
    ])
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
    await advance(BIND_RETRY_DELAY_MS)
    emit(sessionStart(3))
    expect(bindProfileRunSession).toHaveBeenCalledTimes(1)
  })

  it('stops after three failed writes for the same pane and session', async () => {
    const { emit } = setup()
    bindProfileRunSession.mockImplementation(() => Promise.reject(locked()))
    for (let at = 1; at <= 6; at++) {
      emit(sessionStart(at))
      await advance(BIND_RETRY_DELAY_MS)
    }
    await advance(10 * BIND_RETRY_DELAY_MS)
    expect(bindProfileRunSession).toHaveBeenCalledTimes(3)
  })

  it('cancels a pending retry when the binding is uninstalled', async () => {
    const { emit, stop } = setup()
    bindProfileRunSession.mockImplementationOnce(() => Promise.reject(locked()))
    emit(sessionStart(1))
    await advance()
    stop()
    await advance(10 * BIND_RETRY_DELAY_MS)
    expect(bindProfileRunSession).toHaveBeenCalledTimes(1)
  })
})
