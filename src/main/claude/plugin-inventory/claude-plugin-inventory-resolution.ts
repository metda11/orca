// Which plugins a Claude session in `cwd` loads, read from the account's config files alone: the
// install records, the merged `enabledPlugins`, and the org-synced plugins of the signed-in account.
import { basename, isAbsolute, join, relative, sep } from 'node:path'
import {
  readEnabledPlugins,
  selectActiveInstall,
  type SkillDiscoveryPathApi
} from '../../skills/discovery/claude-plugin-skill-sources'
import {
  asRecord,
  parseJsonObject
} from '../../../shared/workspace-setup/setup-script-import-parsers'
import type {
  ClaudeAccountMcpServer,
  ClaudePluginInventoryScope
} from '../../../shared/claude-plugins/claude-plugin-inventory'

const SYNCED_MARKETPLACE = 'synced'
const defaultPathApi: SkillDiscoveryPathApi = { basename, isAbsolute, join, relative, sep }

export type ClaudePluginInventorySources = {
  configDir: string
  /** `<configDir>/plugins/installed_plugins.json`. */
  installedPlugins: string | null
  /** User, project, then project-local settings, the order Claude merges them in. */
  settings: (string | null)[]
  /**
   * Managed settings (`managed-settings.json`, the cached `remote-settings.json`), read only for the
   * `.mcp.json` approval so the panel decides like main's save check. Absent in a WSL snapshot.
   */
  managedSettings?: readonly (string | null)[]
  /** The account's global config (`.claude.json`), which names the signed-in account. */
  globalConfig: string | null
  /** `manifest.json` and folder names of the signed-in account's synced folder. */
  synced: { manifest: string | null; folders: readonly string[] } | null
  /** Marketplaces added from a local folder (`source: directory`), with the `marketplace.json` found there. */
  directoryMarketplaces?: readonly { name: string; root: string; manifest: string | null }[]
}

export type ResolvedClaudePlugin = {
  id: string
  /** The id's `<name>`; the manifest name, read later, takes precedence. */
  name: string
  marketplace: string
  scope: ClaudePluginInventoryScope
  enabled: boolean
  /** Org-synced and marked `required`: Claude loads it whatever `enabledPlugins` says (#179). */
  required?: true
  installPath: string
  /**
   * Where the CLI reads the plugin from when that is not `installPath`: a plugin of a directory
   * marketplace runs from the marketplace's own folder, the cache copy is only the install record
   * (`claude plugin list --json` `readFromFolder`, measured 2.1.x on 2026-11-27).
   */
  sourceFolder?: string
  version?: string
}

/** `<organizationUuid>_<accountUuid>`: the folder under `plugins/synced` the org sync writes for this account. */
export function syncedAccountFolderName(globalConfig: string | null): string | null {
  const account = asRecord(parseJsonObject(globalConfig)?.oauthAccount)
  if (!account) {
    return null
  }
  const { organizationUuid, accountUuid } = account
  const safe = (value: unknown): value is string =>
    typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value)
  return safe(organizationUuid) && safe(accountUuid) ? `${organizationUuid}_${accountUuid}` : null
}

// The live folder of a synced plugin: the manifest's `generation` names it (`<name>~g<N>`, or bare
// `<name>` without one); the sync moves plugins between generations while Claude runs, so a folder
// listed in `staleDirs` never counts and any other `<name>[~gN]` is the fallback.
function liveSyncedFolder(
  name: string,
  generation: unknown,
  stale: ReadonlySet<string>,
  folders: readonly string[]
): string | null {
  const wanted =
    typeof generation === 'number' && Number.isInteger(generation) && generation > 0
      ? `${name}~g${generation}`
      : name
  const present = new Set(folders)
  if (present.has(wanted) && !stale.has(wanted)) {
    return wanted
  }
  const pattern = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(~g\\d+)?$`)
  return folders.find((folder) => pattern.test(folder) && !stale.has(folder)) ?? null
}

function resolveSyncedPlugins(
  sources: ClaudePluginInventorySources,
  enabled: ReadonlyMap<string, boolean>,
  pathApi: SkillDiscoveryPathApi
): ResolvedClaudePlugin[] {
  const accountFolder = syncedAccountFolderName(sources.globalConfig)
  const manifest = parseJsonObject(sources.synced?.manifest ?? null)
  if (!accountFolder || !manifest || !Array.isArray(manifest.plugins)) {
    return []
  }
  const stale = new Set(
    Array.isArray(manifest.staleDirs)
      ? manifest.staleDirs.filter((dir): dir is string => typeof dir === 'string')
      : []
  )
  const plugins: ResolvedClaudePlugin[] = []
  for (const raw of manifest.plugins) {
    const entry = asRecord(raw)
    const name = typeof entry?.name === 'string' ? entry.name : ''
    if (!/^[A-Za-z0-9._-]{1,128}$/.test(name)) {
      continue
    }
    const folder = liveSyncedFolder(name, entry?.generation, stale, sources.synced?.folders ?? [])
    if (!folder) {
      continue
    }
    const id = `${name}@${SYNCED_MARKETPLACE}`
    // Measured 2026-12-09 (Claude Code 2.1.332, #179): a `required` plugin loads even when a
    // `--settings` file sets its id false; `/plugin` badges it "required by your organization".
    const required = entry?.installationPreference === 'required'
    plugins.push({
      id,
      name,
      marketplace: SYNCED_MARKETPLACE,
      scope: 'synced',
      // The manifest lists what is installed for the account (`required` and `available` alike); the CLI
      // loads each unless `enabledPlugins` switches its id off (ClaudeFleetManager workstation.js, measured 2026-09-23).
      enabled: required || enabled.get(id) !== false,
      ...(required ? { required: true as const } : {}),
      // No version: the manifest's is the sync's counter; the CLI shows the folder's plugin.json version.
      installPath: pathApi.join(sources.configDir, 'plugins', 'synced', accountFolder, folder)
    })
  }
  return plugins
}

// The plugin's folder inside a directory marketplace: its `marketplace.json` entry names it as a
// relative `source` ("./name"); anything else (github, npm, absolute or escaping paths) has no local source.
function directorySourceFolder(
  sources: ClaudePluginInventorySources,
  marketplace: string,
  name: string,
  pathApi: SkillDiscoveryPathApi
): string | undefined {
  const dir = sources.directoryMarketplaces?.find((entry) => entry.name === marketplace)
  const plugins = parseJsonObject(dir?.manifest ?? null)?.plugins
  if (!dir || !Array.isArray(plugins)) {
    return undefined
  }
  const entry = plugins.map(asRecord).find((candidate) => candidate?.name === name)
  const source = entry?.source
  if (typeof source !== 'string' || !source.startsWith('./')) {
    return undefined
  }
  const folder = pathApi.join(dir.root, source)
  const rel = pathApi.relative(dir.root, folder)
  return rel === '..' || rel.startsWith(`..${pathApi.sep}`) || pathApi.isAbsolute(rel)
    ? undefined
    : folder
}

/** Every plugin installed for the account, with the install a session in `cwd` would load; null cwd: user scope only. */
export function resolveClaudePluginInventory(
  sources: ClaudePluginInventorySources,
  cwd: string | null,
  pathApi: SkillDiscoveryPathApi = defaultPathApi
): ResolvedClaudePlugin[] {
  const enabled = readEnabledPlugins(sources.settings)
  const installed = parseJsonObject(sources.installedPlugins)?.plugins
  const plugins: ResolvedClaudePlugin[] = []
  if (installed && typeof installed === 'object' && !Array.isArray(installed)) {
    for (const [id, rawInstalls] of Object.entries(installed)) {
      if (!Array.isArray(rawInstalls)) {
        continue
      }
      const candidates = cwd
        ? rawInstalls
        : rawInstalls.filter((install) => asRecord(install)?.scope === 'user')
      const install = selectActiveInstall(candidates, cwd ?? '', pathApi)
      if (!install) {
        continue
      }
      const at = id.lastIndexOf('@')
      const name = at > 0 ? id.slice(0, at) : id
      const marketplace = at > 0 ? id.slice(at + 1) : ''
      const sourceFolder = directorySourceFolder(sources, marketplace, name, pathApi)
      plugins.push({
        id,
        name,
        marketplace,
        scope: install.scope,
        enabled: enabled.get(id) === true,
        installPath: install.installPath,
        ...(sourceFolder ? { sourceFolder } : {}),
        ...(install.version ? { version: install.version } : {})
      })
    }
  }
  const listed = new Set(plugins.map((plugin) => plugin.id))
  return [
    ...plugins,
    ...resolveSyncedPlugins(sources, enabled, pathApi).filter((plugin) => !listed.has(plugin.id))
  ].sort((a, b) => a.id.localeCompare(b.id))
}

// `projects` keys are the folder as Claude saw it; on Windows both separators occur
// (`C:\Users\x` next to `C:/Users/x`, measured 2026-12-09) and drive letters vary in case.
function sameProjectFolder(key: string, cwd: string): boolean {
  const norm = (path: string): string => {
    const unified = path.replace(/\\/g, '/').replace(/\/+$/, '')
    return /^[A-Za-z]:/.test(unified) ? unified.toLowerCase() : unified
  }
  return norm(key) === norm(cwd)
}

function serverNamesOf(value: unknown): string[] {
  const servers = asRecord(value)
  return servers ? Object.keys(servers).sort() : []
}

/**
 * MCP servers the account's global config adds: `mcpServers` at the top (scope user) and in the
 * entry of `cwd` under `projects` (scope local), as `claude mcp add --scope` writes them. A session
 * without `--strict-mcp-config` loads them; with it, none (measured 2026-12-09, Claude Code 2.1.332,
 * #179). A name in both counts once, as local: Claude lets the narrower scope win.
 */
export function accountMcpServers(
  globalConfig: string | null,
  cwd: string | null
): ClaudeAccountMcpServer[] {
  const config = parseJsonObject(globalConfig)
  if (!config) {
    return []
  }
  const projects = asRecord(config.projects)
  const projectKey =
    cwd && projects ? Object.keys(projects).find((key) => sameProjectFolder(key, cwd)) : undefined
  const local = projectKey ? serverNamesOf(asRecord(projects?.[projectKey])?.mcpServers) : []
  const localNames = new Set(local)
  return [
    ...serverNamesOf(config.mcpServers)
      .filter((name) => !localNames.has(name))
      .map((name) => ({ name, scope: 'user' as const })),
    ...local.map((name) => ({ name, scope: 'local' as const }))
  ]
}

/** Declared dependency names -> ids as the CLI resolves them: a bare name means the plugin's own marketplace. */
export function qualifyClaudePluginDependencies(declared: unknown, marketplace: string): string[] {
  const values = Array.isArray(declared) ? declared : declared == null ? [] : [declared]
  return values.flatMap((value) => {
    const named = asRecord(value)?.name
    const name = typeof value === 'string' ? value : typeof named === 'string' ? named : ''
    if (!name) {
      return []
    }
    return [name.includes('@') || !marketplace ? name : `${name}@${marketplace}`]
  })
}
