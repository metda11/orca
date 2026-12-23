import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { PLUGIN_HOST_ID_MAX_LENGTH } from '../../plugins/workers/plugin-host-api-workspace-methods'

// The map card asks before the press what the start would find wrong; main resolves both again.
export const ProfilePreflightParams = lazyZodSchema(() =>
  z
    .object({
      workspaceId: z.string().min(1).max(PLUGIN_HOST_ID_MAX_LENGTH),
      profileId: z.string().min(1).max(64)
    })
    .strict()
)
