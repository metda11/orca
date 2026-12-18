import { describe, expect, it } from 'vitest'
import {
  PLUGIN_HOST_ID_MAX_LENGTH,
  pluginWorkspaceId
} from '../../plugins/workers/plugin-host-api-workspace-methods'
import { ProfilePreflightParams } from './agent-profile-preflight-params'
import { ProfileStartParams } from './agent-profile-start-params'

// The map passes the workspace id the plugin host listed; every id the host lists must reach main (#162).

function rawWorkspaceId(length: number): string {
  const prefix = 'repo-1::C:\\work\\'
  // A workspace without identity is listed by its raw id, which embeds its path.
  return pluginWorkspaceId({ id: prefix + 'a'.repeat(length - prefix.length) })
}

const digest = 'a'.repeat(64)

describe('map params take every workspace id the plugin host lists', () => {
  it.each([513, PLUGIN_HOST_ID_MAX_LENGTH])('accepts a raw id of %i characters', (length) => {
    const workspaceId = rawWorkspaceId(length)
    expect(workspaceId).toHaveLength(length)
    expect(
      ProfileStartParams.safeParse({ workspaceId, profileId: 'p1', expectedDigest: digest }).success
    ).toBe(true)
    expect(ProfilePreflightParams.safeParse({ workspaceId, profileId: 'p1' }).success).toBe(true)
  })

  it('refuses an id longer than the host ever lists', () => {
    const workspaceId = rawWorkspaceId(PLUGIN_HOST_ID_MAX_LENGTH + 1)
    expect(
      ProfileStartParams.safeParse({ workspaceId, profileId: 'p1', expectedDigest: digest }).success
    ).toBe(false)
    expect(ProfilePreflightParams.safeParse({ workspaceId, profileId: 'p1' }).success).toBe(false)
  })
})
