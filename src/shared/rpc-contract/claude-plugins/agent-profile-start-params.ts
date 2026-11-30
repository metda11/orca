import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

// The map names the workspace and the profile it showed; main re-checks both before anything starts.
export const ProfileStartParams = lazyZodSchema(() =>
  z
    .object({
      workspaceId: z.string().min(1).max(512),
      profileId: z.string().min(1).max(64),
      expectedDigest: z.string().regex(/^[0-9a-f]{64}$/)
    })
    .strict()
)
