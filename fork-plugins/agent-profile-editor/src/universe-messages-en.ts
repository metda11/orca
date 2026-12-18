// English texts of the universe panel. universe-messages.ts picks this catalog or
// universe-messages-de.ts by Orca's UI language.
import { plural } from './locale'

export const UNIVERSE_EN = {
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
  columns: {
    profile: 'Profile',
    role: 'Role',
    weight: 'Weight',
    plugins: 'Plugins'
  },
  legend: {
    title: 'How to read the map',
    area: 'Area is context weight: roles, then profiles, then plugins.',
    shared: { term: 'Shared plugin', text: 'loaded by two or more profiles.' },
    synced: {
      term: 'Synced',
      text: 'from your organization; a profile with a plugin list loads it only when it names it, a required one always.'
    },
    mcp: { term: 'MCP servers', text: 'a flat estimate, not a measurement.' },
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
    permissionsFromOrca: 'Orca’s setting',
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
    preflightFailed: 'The profile failed its check on this computer.',
    // Why a start did not happen, by code (profile-start-failure-text.ts); main's English stays in its logs.
    agentUnsupported: 'Profiles only apply to Claude.',
    idInvalid: 'The profile id is invalid.',
    launchFailed: (detail: string) => `The start failed: ${detail}`,
    workspaceChanged: 'Another workspace is focused now. The map is redrawn for it; start again.',
    inProgress: 'This profile is already starting.',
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
  // One wording per preflight finding code (agent-profile-preflight-text.ts); names and paths only.
  finding: {
    plugin_missing: (subject: string) => `Plugin ${subject} is not installed here.`,
    plugin_folder_missing: (subject: string) =>
      `Plugin ${subject} is installed, but its folder is gone from disk.`,
    plugin_dir_missing: (subject: string) => `Plugin folder ${subject} does not exist.`,
    mcp_server_invalid: (_subject: string, server: string) =>
      `MCP server ${server} has neither a command nor a url.`,
    mcp_env_unset: (subject: string, server: string) =>
      `MCP server ${server} reads ${subject}, which is not set in Orca's environment.`,
    mcp_script_missing: (subject: string, server: string) =>
      `MCP server ${server} starts ${subject}, which does not exist.`,
    mcp_tool_server_unknown: (subject: string, server: string) =>
      `Tool ${subject} names MCP server ${server}, which is not defined anywhere this start can see.`,
    mcp_tool_out_of_scope: (subject: string, server: string) =>
      `Tool ${subject} names MCP server ${server}, which this profile's strict MCP scope does not load.`,
    agent_unknown: (subject: string) => `--agent ${subject} names no agent this start can load.`,
    sideload_disabled: (_subject: string, _server: string, flags: string) =>
      `Your organization's managed settings (disableSideloadFlags) make Claude discard ${flags}.`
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
}

export type UniverseMessages = typeof UNIVERSE_EN
