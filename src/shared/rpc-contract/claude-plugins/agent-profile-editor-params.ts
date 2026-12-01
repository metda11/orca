import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const ProfileEditorCatalogParams = lazyZodSchema(() => z.object({}).strict())

// Only the id: the template and the backup rule live in main (resetDefaultAgentProfile).
export const ProfileEditorResetDefaultParams = lazyZodSchema(() =>
  z.object({ id: z.string().min(1).max(64) }).strict()
)

// The editor owns only these fields; anything else is refused, so it cannot reach other profile settings.
export const ProfileEditorSaveParams = lazyZodSchema(() =>
  z
    .object({
      mode: z.enum(['create', 'update']),
      // Safe-id rules are checked by the save, which answers `invalid_profile` instead of a schema error.
      id: z.string().min(1).max(64),
      baseId: z.string().min(1).max(64).optional(),
      baseDigest: z
        .string()
        .regex(/^[0-9a-f]{64}$/)
        .optional(),
      fields: z
        .object({
          name: z.string().max(200),
          group: z.string().max(200).optional(),
          description: z.string().max(4000).optional(),
          permissionsNote: z.string().max(4000).optional(),
          enabledPlugins: z.array(z.string().min(1).max(300)).max(500).nullable(),
          mcpServerNames: z.array(z.string().min(1).max(300)).max(200).nullable()
        })
        .strict()
    })
    .strict()
)
