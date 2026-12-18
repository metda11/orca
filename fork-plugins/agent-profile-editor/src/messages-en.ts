// English texts of the editor panel. messages.ts picks this catalog or messages-de.ts by Orca's UI
// language.
import type {
  AgentProfileCopyOnlyReason,
  AgentProfileResetDefaultRefusal,
  AgentProfileSaveRefusal
} from '../../../src/shared/agent-profile/editor/agent-profile-editor-types'
import type {
  EditorFailure,
  RefusalCause
} from '../../../src/shared/agent-profile/editor/editor-failure'
import { plural } from './locale'

export const MESSAGES_EN = {
  title: 'Agent profiles',
  loading: 'Loading profiles…',
  retry: 'Try again',
  noProfiles: 'No profiles yet',
  noProfilesHint: 'Create one to choose what Claude loads at the start.',
  profileLabel: 'Profile',
  newProfile: 'New',
  copyProfile: 'Copy',
  copyToEdit: 'Copy to edit',
  newProfileName: 'New profile',
  groups: { local: 'Local', default: 'Default', central: 'Central' },
  badges: { local: 'Local', default: 'Default', central: 'Central', account: 'Account' },
  copyOnly: {
    central: 'A central profile is shared by your team and cannot be changed here.',
    default: 'A default profile stays as shipped. Copy it to change it.',
    account: 'This profile is linked to a Claude account. Copying it drops the account link.'
  } satisfies Record<AgentProfileCopyOnlyReason, string>,
  readOnlyTitle: 'Read-only',
  reset: {
    outdatedTitle: 'Newer template available',
    outdated:
      'This default profile is an older copy of its template. Reset it to get the current one.',
    editedTitle: 'Changed default profile',
    edited: (backupId: string) =>
      `This default profile differs from its template. A reset keeps your version as the local profile "${backupId}".`,
    button: 'Reset to template',
    resetting: 'Resetting…',
    done: 'Reset to the current template.',
    doneWithBackup: (backupId: string) =>
      `Reset to the current template. Your version is kept as "${backupId}".`,
    failureTitle: 'Not reset',
    reasons: {
      unknown_default: 'Orca has no template for this profile.',
      shadowed_by_central: 'A central profile with this ID hides the default profile.',
      unavailable: 'This Orca cannot store profiles.'
    } satisfies Record<AgentProfileResetDefaultRefusal, string>
  },
  fields: {
    id: 'ID',
    idHint: 'Letters, digits, dash and underscore, up to 64 characters.',
    idInvalid: 'Use letters, digits, dash and underscore only (1 to 64 characters).',
    idTaken: 'This ID is already used by another profile.',
    name: 'Name',
    nameRequired: 'A name is required.',
    group: 'Group',
    description: 'Description',
    permissionsNote: 'Permissions note'
  },
  unchangedNote: 'Model, permissions and system prompt stay unchanged.',
  weight: {
    title: 'Context weight',
    total: 'Total weight',
    measured: 'Measured (plugins)',
    estimated: 'Estimated (MCP, about 3,000 per server)',
    atLeast: 'at least',
    measuring: (n: number) => `${n} ${plural(n, 'plugin is', 'plugins are')} being measured`,
    failed: (n: number) =>
      `${n} ${plural(n, 'measurement', 'measurements')} failed and not counted`,
    unknown: (n: number) =>
      `${n} ${plural(n, 'plugin is', 'plugins are')} not installed and not counted`,
    dirs: (n: number) =>
      `${n} plugin ${plural(n, 'folder', 'folders')} cannot be measured and not counted`,
    unavailableTitle: 'Weights unavailable',
    unavailable: {
      runtime_unavailable: 'Orca could not be reached, so no weights are shown.',
      refused: 'Orca refused to read the weights.',
      timeout: 'Reading the weights took too long.',
      too_large: 'The weights answer was too large.',
      failed: 'The weights could not be read.'
    } satisfies Record<EditorFailure['kind'], string>,
    accountOnly: {
      ssh: 'This workspace runs on an SSH host: only your account’s plugins are weighed.',
      runtime: 'This workspace runs on another host: only your account’s plugins are weighed.',
      wsl: 'This workspace is in WSL: only your account’s plugins are weighed.',
      'no-workspace': 'No workspace is open: only your account’s plugins are weighed.'
    },
    mcpJsonNote: 'The workspace .mcp.json is not considered.'
  },
  plugins: {
    title: 'Plugins',
    mode: { default: 'Claude default', custom: 'Custom selection' },
    backToDefault: 'Back to Claude default',
    firstSwitchNote:
      'Switching one plugin turns the Claude default into a fixed list: plugins you install later stay off for this profile.',
    organization: 'Organization',
    organizationOff: 'Organization – off in Claude’s settings',
    organizationRequired: 'Organization – required, always loads',
    notInstalled: 'Not installed',
    empty: 'No plugins are installed.',
    switchLabel: (name: string) => `Plugin ${name}`
  },
  delta: {
    measured: (formatted: string) => `+${formatted} measured`,
    estimated: (formatted: string) => `+~${formatted} MCP estimated`,
    measuring: 'measuring…',
    failed: 'measurement failed',
    none: '–'
  },
  mcp: {
    title: 'MCP servers',
    strictLabel: 'Load only profile servers',
    strictHint:
      'Off: Claude loads the servers of your plugins and the workspace. On: only the servers switched on here.',
    strictSaves: (formatted: string) => `Saves ~${formatted} estimated`,
    strictCosts: (formatted: string) => `Adds ~${formatted} estimated`,
    noProfileServers:
      'This profile has no MCP servers of its own yet. Switch on a server of the workspace or a plugin below, or add a new one.',
    fromPlugin: 'from a plugin',
    fromWorkspace: 'from the workspace',
    fromAccount: 'your own server (.claude.json), off with a strict scope',
    newServer: 'new, not saved yet',
    notLoaded: 'not loaded',
    unapproved: 'not approved in Claude for this folder',
    recopy: {
      stale: 'Copy out of date',
      pending: 'Copied again on save',
      copy: 'Copy again',
      keep: 'Keep old copy',
      commandChanged:
        'Command changed in the .mcp.json (command, arguments or URL). Copied again, it runs in every workspace this profile starts in: check it there first.',
      // Matched by name only: the source need not be where the copy came from (#120).
      fromWorkspace: (workspace: string) =>
        `Compared by name with the .mcp.json of ${workspace}; copying again takes that config`,
      fromPlugin: (plugin: string) =>
        `Compared by name with plugin ${plugin}; copying again takes that config`
    },
    readOnlyNote:
      'Servers of plugins and the workspace follow the plugin switches. Turn on “Load only profile servers” to pick them one by one.',
    copyNote:
      'Saving copies the config of a workspace or plugin server into the profile. Later changes to the .mcp.json or a plugin update do not reach the copy by themselves: a profile server that differs from the server of the same name in this workspace or a plugin is marked “Copy out of date”, and “Copy again” takes that server’s current config on save. A copied workspace server then starts in every workspace this profile starts in, so only servers you approved in Claude for this folder can be copied: in Claude’s prompt, or in enabledMcpjsonServers of your own settings. The repository’s own .claude/settings.json does not count. An approval in your own or managed settings covers every repository: copy only from a repository you trust.',
    switchLabel: (name: string) => `MCP server ${name}`,
    add: {
      open: 'Add server',
      title: 'New MCP server',
      name: 'Name',
      nameHint: 'Letters, digits, dash and underscore, up to 64 characters.',
      type: 'Type',
      types: { stdio: 'Command (stdio)', http: 'HTTP', sse: 'SSE' },
      command: 'Command',
      args: 'Arguments, one per line',
      env: 'Environment, one NAME=${VARIABLE} per line',
      url: 'URL',
      headers: 'Headers, one Name: ${VARIABLE} per line',
      secretsHint:
        'No secret goes in here as text: environment and header values, and a token in the arguments (--api-key) or the URL (?api_key=), are ${VARIABLE} references that Claude fills in from the environment at the start.',
      problems: {
        nameInvalid: 'Use letters, digits, dash and underscore only (1 to 64 characters).',
        nameTaken: 'A server with this name is already listed.',
        urlInvalid: 'Enter an http or https URL.',
        urlCredentials:
          'No user name, password or token in the URL: a token parameter (such as api_key) takes a ${VARIABLE} reference, or put the token in a header as ${VARIABLE}.',
        args: 'A token after --token, --api-key or a similar flag must be a ${VARIABLE} reference, so no secret is stored.',
        env: 'Each line NAME=${VARIABLE}. A value written out is refused, so no secret is stored.',
        headers:
          'Each line Name: ${VARIABLE} or Name: Bearer ${VARIABLE}. A value written out is refused.'
      },
      submit: 'Add',
      cancel: 'Cancel'
    }
  },
  tip: {
    badge: (runs: number) => `No use detected in ${runs} runs`,
    text: (runs: number) => `No skill, agent or MCP call detected in the last ${runs} runs`
  },
  save: {
    save: 'Save',
    create: 'Create profile',
    saving: 'Saving…',
    discard: 'Discard changes',
    saved: 'Saved. Selectable in the start picker.',
    confirmDiscardTitle: 'Discard unsaved changes?',
    confirmDiscard: 'Discard',
    keepEditing: 'Keep editing',
    restored: 'Unsaved draft restored.',
    changedTitle: 'Changed meanwhile',
    changed: 'This profile was changed after you started editing.',
    reload: 'Reload',
    saveAsCopy: 'Save as copy',
    gone: 'The profile you were editing no longer exists. The draft was discarded.',
    failureTitle: 'Not saved',
    reasons: {
      invalid_profile: 'The profile is not valid. Check the name and ID.',
      account_profile:
        'A profile linked to a Claude account cannot be changed here. Copy it instead.',
      default_read_only: 'A default profile cannot be changed. Copy it instead.',
      reserved_default_id: 'This ID belongs to a default profile.',
      central_id: 'A central profile already uses this ID.',
      id_taken: 'This ID is already used by another profile.',
      not_found: 'The profile does not exist any more.',
      conflict: 'The profile was changed after you started editing.',
      unknown_mcp_server:
        'An MCP server could not be read where it was picked: the profile, the workspace .mcp.json or the plugin.',
      unapproved_mcp_server:
        'A workspace MCP server is not approved in Claude for its folder, or rejected there. Approve it in Claude, then save again.',
      invalid_mcp_server:
        'A new MCP server is not valid: environment and header values must be ${VARIABLE} references.',
      unavailable: 'This Orca cannot store profiles.'
    } satisfies Record<AgentProfileSaveRefusal, string>,
    requestFailed: {
      runtime_unavailable: 'Orca could not be reached.',
      refused: 'Orca refused the request.',
      timeout: 'Orca took too long to answer.',
      too_large: 'The request was too large.',
      failed: 'The request failed.'
    } satisfies Record<EditorFailure['kind'], string>
  },
  loadFailed: {
    runtime_unavailable: 'Orca could not be reached. Is the app running?',
    refused: 'Orca refused to list the profiles.',
    timeout: 'Orca took too long to answer.',
    too_large: 'The profile list was too large.',
    failed: 'The profiles could not be loaded.'
  } satisfies Record<EditorFailure['kind'], string>,
  loadRefused: {
    method_missing:
      'This Orca cannot edit profiles. The editor needs the INNONAV fork of Orca (the profile methods are fork code).',
    access_denied:
      'Orca did not accept the access of this plugin. Restart Orca, then try again; if it persists, the plugin may be reaching a different Orca instance.'
  } satisfies Record<RefusalCause, string>,
  tipsBasis:
    'Tips come from your recent runs. Skills, subagents and MCP calls are detected; slash commands and hooks are not.',
  usageUnavailable: 'Usage tips are not available: usage tracking is off or has no runs yet.'
}

export type Messages = typeof MESSAGES_EN
