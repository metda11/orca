// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREFLIGHT_WAIT_MS } from '../../../../shared/agent-profile/agent-profile-start-rule'
import type { AgentProfileStartCheck } from '@/lib/agent-session/launch/profile/agent-profile-preflight-check'
import { useAgentProfilePreflight } from './use-agent-profile-preflight'

const { checkAgentProfileForStart } = vi.hoisted(() => ({
  checkAgentProfileForStart: vi.fn()
}))
vi.mock('@/lib/agent-session/launch/profile/agent-profile-preflight-check', () => ({
  checkAgentProfileForStart
}))

function answer(over: Partial<AgentProfileStartCheck> = {}): AgentProfileStartCheck {
  return { checked: true, canStart: true, blockMessage: '', errors: [], warnings: [], ...over }
}

function deferred(): {
  promise: Promise<AgentProfileStartCheck>
  resolve: (check: AgentProfileStartCheck) => void
} {
  let resolve!: (check: AgentProfileStartCheck) => void
  const promise = new Promise<AgentProfileStartCheck>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('useAgentProfilePreflight', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    checkAgentProfileForStart.mockReset()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('has nothing to report while no profile is chosen', () => {
    const { result } = renderHook(() => useAgentProfilePreflight(null, null))
    expect(result.current).toBeUndefined()
    expect(checkAgentProfileForStart).not.toHaveBeenCalled()
  })

  it('drops the answer for an earlier choice', async () => {
    const first = deferred()
    const second = deferred()
    checkAgentProfileForStart.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { result, rerender } = renderHook(({ id }) => useAgentProfilePreflight(id, null), {
      initialProps: { id: 'a' }
    })
    rerender({ id: 'b' })
    await act(async () => {
      first.resolve(answer({ canStart: false, blockMessage: 'a is broken' }))
    })
    expect(result.current).toEqual({ status: 'checking', elapsedMs: 0 })

    await act(async () => {
      second.resolve(answer())
    })
    expect(result.current?.status).toBe('done')
    expect(result.current?.check?.blockMessage).toBe('')
  })

  it('reports the answer for the chosen profile and passes the folder on', async () => {
    checkAgentProfileForStart.mockResolvedValue(answer({ canStart: false, blockMessage: 'bad' }))
    const { result } = renderHook(() => useAgentProfilePreflight('a', '/repo'))
    await act(async () => {})
    expect(checkAgentProfileForStart).toHaveBeenCalledWith({ profileId: 'a', cwd: '/repo' })
    expect(result.current).toMatchObject({ status: 'done', elapsedMs: PREFLIGHT_WAIT_MS })
    expect(result.current?.check?.blockMessage).toBe('bad')
  })

  it('reaches the wait limit when the check stays slow', async () => {
    checkAgentProfileForStart.mockReturnValue(deferred().promise)
    const { result } = renderHook(() => useAgentProfilePreflight('a', null))
    expect(result.current).toEqual({ status: 'checking', elapsedMs: 0 })
    await act(async () => {
      vi.advanceTimersByTime(PREFLIGHT_WAIT_MS)
    })
    expect(result.current).toEqual({ status: 'checking', elapsedMs: PREFLIGHT_WAIT_MS })
  })

  it('restarts the wait for a newly chosen profile', async () => {
    checkAgentProfileForStart.mockReturnValue(deferred().promise)
    const { result, rerender } = renderHook(({ id }) => useAgentProfilePreflight(id, null), {
      initialProps: { id: 'a' }
    })
    await act(async () => {
      vi.advanceTimersByTime(PREFLIGHT_WAIT_MS)
    })
    rerender({ id: 'b' })
    expect(result.current).toEqual({ status: 'checking', elapsedMs: 0 })
  })

  it("reports 'unchecked' when the check could not run", async () => {
    checkAgentProfileForStart.mockResolvedValue(answer({ checked: false }))
    const { result } = renderHook(() => useAgentProfilePreflight('a', null))
    await act(async () => {})
    expect(result.current?.status).toBe('unchecked')
  })
})
