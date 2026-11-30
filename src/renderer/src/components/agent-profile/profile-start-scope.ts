type PickedProfileScope = { id: string; consumed: boolean }

let scope: PickedProfileScope | null = null

/**
 * The menu launch builds its arguments synchronously, so the profile the picker chose rides along
 * as a scope around that call instead of through the launch callback's signature. `consumed` tells
 * the caller whether the launch took the profile; a launch that turns asynchronous would not.
 */
export function withPickedAgentProfile<T>(
  id: string,
  run: () => T
): { result: T; consumed: boolean } {
  const previous = scope
  const own: PickedProfileScope = { id, consumed: false }
  scope = own
  try {
    const result = run()
    return { result, consumed: own.consumed }
  } finally {
    scope = previous
  }
}

/** Launch arguments for the profile picked in the scope; empty outside it. */
export function pickedProfileLaunchArgs(): { agentProfileId?: string } {
  if (!scope) {
    return {}
  }
  scope.consumed = true
  return { agentProfileId: scope.id }
}
