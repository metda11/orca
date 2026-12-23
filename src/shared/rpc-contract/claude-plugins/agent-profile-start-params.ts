import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { PLUGIN_HOST_ID_MAX_LENGTH } from '../../plugins/workers/plugin-host-api-workspace-methods'

// The map names the workspace and the profile it showed; main re-checks both before anything starts.
// Why the host's limit: the map passes the workspace id the plugin host listed, a raw id with its path.
export const ProfileStartParams = lazyZodSchema(() =>
  z
    .object({
      workspaceId: z.string().min(1).max(PLUGIN_HOST_ID_MAX_LENGTH),
      profileId: z.string().min(1).max(64),
      expectedDigest: z.string().regex(/^[0-9a-f]{64}$/)
    })
    .strict()
)
