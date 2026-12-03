import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const ProfileEditorCatalogParams = lazyZodSchema(() => z.object({}).strict())

// The folder whose plugins and approved `.mcp.json` servers the copies are compared with; none: the account's plugins only.
export const ProfileEditorMcpCopiesParams = lazyZodSchema(() =>
  z.object({ cwd: z.string().min(1).max(4096).optional() }).strict()
)

// Only the id: the template and the backup rule live in main (resetDefaultAgentProfile).
export const ProfileEditorResetDefaultParams = lazyZodSchema(() =>
  z.object({ id: z.string().min(1).max(64) }).strict()
)

// The editor owns only these fields; anything else is refused, so it cannot reach other profile settings.
export const ProfileEditorSaveParams = lazyZodSchema(() => {
  const folder = z.string().min(1).max(4096)
  const name = z.string().min(1).max(300)
  const text = z.string().max(2000)
  const values = z.record(z.string().max(128), text)
  // The shape only: whether env and header values are `${VAR}` references, and the URL carries no
  // credentials, main checks itself (checkNewMcpServerConfig) and answers `invalid_mcp_server`.
  const config = z.discriminatedUnion('type', [
    z
      .object({ type: z.literal('stdio'), command: text, args: z.array(text).max(50), env: values })
      .strict(),
    z.object({ type: z.literal('http'), url: text, headers: values }).strict(),
    z.object({ type: z.literal('sse'), url: text, headers: values }).strict()
  ])
  // Where main copies a server's config from on save.
  const source = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('workspace'), cwd: folder, name }).strict(),
    z
      .object({ kind: z.literal('plugin'), cwd: folder.nullable(), pluginId: name, server: name })
      .strict(),
    z.object({ kind: z.literal('new'), config }).strict()
  ])
  return z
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
          mcpServerNames: z.array(z.string().min(1).max(300)).max(200).nullable(),
          mcpServerSources: z.record(name, source).optional(),
          // Own servers to copy again from their source (#120); main reads the config itself.
          mcpServerRecopy: z.array(name).max(200).optional()
        })
        .strict()
    })
    .strict()
})
