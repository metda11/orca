import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

// The map card asks before the press what the start would find wrong; main resolves both again.
export const ProfilePreflightParams = lazyZodSchema(() =>
  z
    .object({
      workspaceId: z.string().min(1).max(512),
      profileId: z.string().min(1).max(64)
    })
    .strict()
)
