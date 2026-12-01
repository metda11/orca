// Every text of the profile universe panel. English only, like the editor's messages.ts: the plugin
// has no access to Orca's translations.
import type { AgentProfileCatalogWarning } from '../../../src/shared/agent-profile/agent-profile-catalog'
import type { ProfileStartFailureCode } from '../../../src/shared/agent-profile/universe/profile-start-answer'
import type { UniverseStartAnswer } from '../../../src/shared/agent-profile/universe/universe-answers'

export { formatTokens } from './messages'

const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many)

export type StartFailureCode = Extract<UniverseStartAnswer, { ok: false }>['code']

export const U = {
  title: 'Profile universe',
  loading: 'Loading the profile map…',
  refresh: 'Refresh',
  retry: 'Try again',
  methodMissing:
    'This Orca has no profile map support. It needs the INNONAV fork of Orca (the start and the weights come from it).',
  empty: {
    title: 'No profiles yet',
    description: 'Create a profile in the editor, then it shows up here.'
  },
  unnamedRole: 'No group',
  tokens: (formatted: string) => `${formatted} tokens`,
  atLeast: 'at least',
  more: {
    profiles: (n: number) => `+${n} more ${plural(n, 'profile', 'profiles')} in the table`,
    plugins: (n: number) => `+${n}`
  },
  unknownWeight: 'weight unknown',
  mapLabel: 'Profile map: area is context weight',
  tableLabel: 'Profiles',
  columns: { profile: 'Profile', role: 'Role', weight: 'Weight', plugins: 'Plugins' },
  legend: {
    title: 'How to read the map',
    area: 'Area is context weight: roles, then profiles, then plugins.',
    shared: 'Shared plugin: loaded by two or more profiles.',
    synced: 'Synced: your organization forces it into every profile.',
    mcp: 'MCP servers: a flat estimate, not a measurement.',
    pending: 'Measuring: shown as a thin tile until the number arrives.'
  },
  badge: {
    shared: (count: number) => `shared ×${count}`,
    synced: 'synced',
    mcp: 'MCP estimated',
    measuring: 'measuring',
    failed: 'not measured',
    central: 'Central',
    default: 'Default',
    local: 'Local',
    account: 'Account'
  },
  weights: {
    workspaceMissing: 'No workspace is open: only your account’s plugins are weighed.',
    unavailable: 'No weights are shown, so all areas are equal.'
  },
  card: {
    back: 'Back to the map',
    brings: 'Plugins it loads',
    noPlugins: 'No plugins load.',
    implicitPlugins: 'Loads whatever your account has enabled. Open the editor to see the list.',
    switchesOff: 'Switches off',
    nothingOff: 'Nothing',
    mcpEstimated: (count: number, formatted: string) =>
      `${count} MCP ${plural(count, 'server', 'servers')}, about ${formatted} tokens (estimated)`,
    weight: 'Weight',
    measured: 'Measured (plugins)',
    estimated: 'Estimated (MCP)',
    model: 'Model',
    permissions: 'Permissions',
    toolsAllowed: (n: number) => `${n} allowed`,
    toolsDenied: (n: number) => `${n} denied`,
    unmeasured: (n: number) =>
      `${n} ${plural(n, 'plugin is', 'plugins are')} not measured and not counted`,
    unknown: (n: number) =>
      `${n} ${plural(n, 'plugin is', 'plugins are')} not installed and not counted`,
    dirs: (n: number) =>
      `${n} plugin ${plural(n, 'folder', 'folders')} cannot be measured and not counted`,
    sharedWith: (n: number) => `also in ${n} other ${plural(n, 'profile', 'profiles')}`
  },
  editor: {
    open: 'Open in editor',
    view: 'View in editor',
    hint: 'Open the Agent profiles panel in the right sidebar to edit this profile.'
  },
  start: {
    button: (workspace: string) => `Start in ${workspace}`,
    starting: 'Starting…',
    started: 'Started. The Claude terminal opened in the workspace.',
    failedTitle: 'Not started',
    findings: 'Preflight found:',
    refused: {
      no_workspace: 'Open a workspace to start a profile in it.',
      unknown: 'The profile no longer exists.',
      stale: 'The profile changed since the map was drawn. The map is refreshed.',
      host_unsupported:
        'Profiles only start on this computer, not on a remote host, WSL or the web client.',
      account_unsupported: 'A profile linked to a Claude account cannot start yet.'
    },
    runtime: {
      runtime_unavailable: 'Orca could not be reached.',
      refused: 'Orca refused the start.',
      timeout: 'Orca took too long to start the profile.',
      too_large: 'The answer was too large.',
      failed: 'The start failed.'
    }
  },
  preflight: {
    checking: 'Checking the profile on this computer…',
    blockedTitle: 'Start is blocked',
    blocked: 'Fix these on this computer first, then check again:',
    recheck: 'Check again',
    warningsTitle: 'Starts with warnings',
    unavailable: 'The profile could not be checked in advance. The start checks it.'
  },
  central: {
    title: 'Central profile folder',
    unreadable: (path: string) =>
      `The folder cannot be read: ${path}. Its profiles are missing from the map.`,
    writable: (path: string) =>
      `Other users can write to ${path}, so they could change these profiles.`,
    invalid: (file: string) => `${file} is not a valid profile and is left out.`,
    duplicate: (file: string, id: string) =>
      `${file} repeats the profile id "${id}" and is left out.`
  },
  loadFailed: {
    runtime_unavailable: 'Orca could not be reached. Is the app running?',
    refused: 'Orca refused to read the profiles.',
    timeout: 'Orca took too long to answer.',
    too_large: 'The profile list was too large.',
    failed: 'The profiles could not be loaded.'
  }
} as const

/** One central folder warning, in words; paths and file names only, never file contents. */
export function centralWarningText(warning: AgentProfileCatalogWarning): string {
  switch (warning.code) {
    case 'central_folder_unreadable':
      return U.central.unreadable(warning.path)
    case 'central_folder_writable_by_others':
      return U.central.writable(warning.path)
    case 'central_profile_invalid':
      return U.central.invalid(warning.file)
    case 'central_profile_duplicate_id':
      return U.central.duplicate(warning.file, warning.id)
  }
}

/** Why Start is closed before the press, in words. Only reasons the map can know. */
export function startBlockedText(code: ProfileStartFailureCode): string | null {
  switch (code) {
    case 'no_workspace':
    case 'unknown':
    case 'stale':
    case 'host_unsupported':
    case 'account_unsupported':
      return U.start.refused[code]
    default:
      return null
  }
}
