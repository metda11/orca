// Built from src/worker.ts by build.mjs. Do not edit.

// src/shared/file-access/wsl-paths.ts
var SLASH_CHAR_CODE = "/".charCodeAt(0);
var BACKSLASH_CHAR_CODE = "\\".charCodeAt(0);
function isPathSeparatorCharCode(charCode) {
  return charCode === SLASH_CHAR_CODE || charCode === BACKSLASH_CHAR_CODE;
}
function startsWithTwoPathSeparators(path) {
  return isPathSeparatorCharCode(path.charCodeAt(0)) && isPathSeparatorCharCode(path.charCodeAt(1));
}
function parseWslUncPath(path) {
  if (!startsWithTwoPathSeparators(path)) {
    return null;
  }
  const normalized = path.includes("\\") ? path.replace(/\\/g, "/") : path;
  const match = normalized.match(/^\/\/(?:[?.]\/UNC\/)?(wsl\.localhost|wsl\$)\/([^/]+)(\/.*)?$/i);
  if (!match) {
    return null;
  }
  return {
    distro: match[2],
    linuxPath: match[3] ? fromWindowsWslNameChars(match[3]) : "/"
  };
}
var WINDOWS_WSL_NAME_CHAR_STAND_INS = /[\uF05C\uF03A\uF02A\uF03F\uF022\uF03C\uF03E\uF07C]/g;
function fromWindowsWslNameChars(windowsTail) {
  return windowsTail.replace(
    WINDOWS_WSL_NAME_CHAR_STAND_INS,
    (char) => String.fromCharCode(char.charCodeAt(0) - 61440)
  );
}

// src/shared/agent-profile/editor/agent-profile-weights-target.ts
var accountOnly = (reason) => ({
  params: {},
  scope: "account-only",
  reason
});
function profileWeightsTarget(workspace) {
  if (!workspace) {
    return accountOnly("no-workspace");
  }
  const { hostId, path } = workspace;
  if (hostId !== null && hostId !== "local") {
    return accountOnly(hostId.startsWith("ssh:") ? "ssh" : "runtime");
  }
  return parseWslUncPath(path) ? accountOnly("wsl") : { params: { cwd: path } };
}

// src/cli/agent-profile-editor-client/runtime-rpc.ts
import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createConnection } from "node:net";
var RuntimeRpcError = class extends Error {
  constructor(code, message, rpcCode, retryable = false) {
    super(message);
    this.code = code;
    this.rpcCode = rpcCode;
    this.retryable = retryable;
    this.name = "RuntimeRpcError";
  }
  code;
  rpcCode;
  retryable;
};
var isRecord = (value) => typeof value === "object" && value !== null;
var MAX_REQUEST_BYTES = 1024 * 1024;
var MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
var CONNECT_ERRORS = /* @__PURE__ */ new Set(["ENOENT", "ECONNREFUSED"]);
function userDataPath() {
  const fromEnv = process.env.ORCA_USER_DATA_PATH;
  if (fromEnv) {
    return fromEnv;
  }
  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", "orca");
  }
  if (process.platform === "win32") {
    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "orca");
  }
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "orca");
}
var RELOCATED_SOCKET_PREFIX = "/tmp/.orca-daemon-";
function isPrivateSocketDir(endpoint) {
  const uid = process.getuid?.();
  if (uid === void 0 || !endpoint.startsWith(`${RELOCATED_SOCKET_PREFIX}${uid}/`)) {
    return true;
  }
  const runtimeDir = dirname(endpoint);
  return [dirname(runtimeDir), runtimeDir].every((dir) => {
    try {
      const entry = lstatSync(dir);
      return entry.isDirectory() && entry.uid === uid && (entry.mode & 63) === 0;
    } catch {
      return false;
    }
  });
}
var defaultRuntimeDeps = {
  isTrustedEndpoint: isPrivateSocketDir,
  readMetadata: () => {
    try {
      return JSON.parse(readFileSync(join(userDataPath(), "orca-runtime.json"), "utf8"));
    } catch {
      throw new RuntimeRpcError("runtime_unavailable", "Orca runtime metadata could not be read.");
    }
  },
  connect: (endpoint) => createConnection(endpoint)
};
function endpointOf(metadata) {
  const transport = metadata.transports?.find(
    (candidate) => candidate.kind === "named-pipe" || candidate.kind === "unix"
  );
  if (!transport || typeof metadata.authToken !== "string" || metadata.authToken === "") {
    throw new RuntimeRpcError("runtime_unavailable", "Orca runtime metadata is incomplete.");
  }
  return { endpoint: transport.endpoint, token: metadata.authToken };
}
function exchange(deps, metadata, method, params, timeoutMs) {
  const { endpoint, token } = endpointOf(metadata);
  if (deps.isTrustedEndpoint && !deps.isTrustedEndpoint(endpoint)) {
    return Promise.reject(
      new RuntimeRpcError("runtime_unavailable", "The Orca socket directory is not private.")
    );
  }
  const id = randomUUID();
  const request = `${JSON.stringify({ id, authToken: token, method, params })}
`;
  if (Buffer.byteLength(request, "utf8") > MAX_REQUEST_BYTES) {
    return Promise.reject(new RuntimeRpcError("too_large", "The request is too large for Orca."));
  }
  return new Promise((resolve, reject) => {
    const socket = deps.connect(endpoint);
    let pending = "";
    let settled = false;
    let timer;
    const finish = (outcome) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      pending = "";
      socket.destroy();
      if ("error" in outcome) {
        reject(outcome.error);
      } else {
        resolve(outcome.value);
      }
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => finish({ error: new RuntimeRpcError("timeout", "Orca did not answer in time.") }),
        timeoutMs
      );
    };
    const invalid = () => finish({ error: new RuntimeRpcError("invalid_response", "Orca sent an unreadable answer.") });
    arm();
    socket.setEncoding("utf8");
    socket.on("error", (error) => {
      finish({
        error: new RuntimeRpcError(
          "runtime_unavailable",
          "Orca is not reachable.",
          void 0,
          CONNECT_ERRORS.has(error.code ?? "")
        )
      });
    });
    socket.on(
      "close",
      () => finish({ error: new RuntimeRpcError("runtime_unavailable", "Orca closed the connection.") })
    );
    socket.on("connect", () => socket.write(request));
    socket.on("data", (chunk) => {
      pending += chunk;
      if (pending.length > MAX_RESPONSE_BYTES) {
        finish({ error: new RuntimeRpcError("too_large", "Orca sent too large an answer.") });
        return;
      }
      let newline = pending.indexOf("\n");
      while (newline !== -1 && !settled) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        newline = pending.indexOf("\n");
        if (line === "") {
          continue;
        }
        let frame;
        try {
          frame = JSON.parse(line);
        } catch {
          invalid();
          return;
        }
        if (!isRecord(frame)) {
          invalid();
          return;
        }
        if (frame._keepalive === true) {
          arm();
          continue;
        }
        if (frame.id !== id) {
          invalid();
          return;
        }
        const meta = isRecord(frame._meta) ? frame._meta : void 0;
        if (typeof meta?.runtimeId === "string" && metadata.runtimeId !== void 0 && meta.runtimeId !== metadata.runtimeId) {
          finish({
            error: new RuntimeRpcError("runtime_unavailable", "Orca restarted during the request.")
          });
          return;
        }
        if (frame.ok === true) {
          finish({ value: frame.result });
        } else if (frame.ok === false) {
          const error = isRecord(frame.error) ? frame.error : void 0;
          finish({
            error: new RuntimeRpcError(
              "rpc_error",
              typeof error?.message === "string" ? error.message : "Orca refused the request.",
              typeof error?.code === "string" ? error.code : void 0
            )
          });
        } else {
          invalid();
        }
        return;
      }
    });
  });
}
async function callRuntime(method, params, timeoutMs, deps = defaultRuntimeDeps) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await exchange(deps, deps.readMetadata(), method, params, timeoutMs);
    } catch (error) {
      lastError = error;
      if (!(error instanceof RuntimeRpcError && error.retryable)) {
        throw error;
      }
    }
  }
  throw lastError;
}

// src/cli/agent-profile-editor-client/editor-request-error.ts
var REFUSED_RPC_CODES = /* @__PURE__ */ new Set(["forbidden", "unauthorized", "method_not_found"]);
var MAX_DETAIL_LENGTH = 200;
function failureFromRuntimeError(error) {
  if (!(error instanceof RuntimeRpcError)) {
    return { kind: "failed" };
  }
  switch (error.code) {
    case "runtime_unavailable":
      return { kind: "runtime_unavailable" };
    case "timeout":
      return { kind: "timeout" };
    case "too_large":
      return { kind: "too_large" };
    case "rpc_error":
      return REFUSED_RPC_CODES.has(error.rpcCode ?? "") ? { kind: "refused", detail: error.rpcCode } : { kind: "failed", detail: error.message.slice(0, MAX_DETAIL_LENGTH) };
    case "invalid_response":
      return { kind: "failed" };
  }
}

// src/shared/agent-profile/editor/agent-profile-mcp-sources.ts
function mcpSourceFolders(sources) {
  const folders = /* @__PURE__ */ new Set();
  for (const source of Object.values(sources)) {
    if (source.kind !== "new" && source.cwd !== null) {
      folders.add(source.cwd);
    }
  }
  return [...folders];
}

// src/cli/agent-profile-editor-client/editor-save-request.ts
function readableWorkspaceFolders(workspaces) {
  const folders = /* @__PURE__ */ new Set();
  for (const workspace of workspaces) {
    const target = profileWeightsTarget(workspace);
    if ("cwd" in target.params) {
      folders.add(target.params.cwd);
    }
  }
  return folders;
}
async function refuseForeignMcpFolders(request, listWorkspaces) {
  const folders = mcpSourceFolders(request.fields.mcpServerSources ?? {});
  if (folders.length === 0) {
    return null;
  }
  const readable = readableWorkspaceFolders(await listWorkspaces().catch(() => []));
  return folders.every((folder) => readable.has(folder)) ? null : { ok: false, reason: "unknown_mcp_server" };
}

// src/shared/agent-profile/universe/profile-editor-plugin-key.ts
var PROFILE_EDITOR_PLUGIN_ID = "agent-profile-editor";
var PROFILE_EDITOR_PANEL_ID = "editor";
function isProfileEditorPluginKey(pluginKey) {
  const parts = pluginKey.split(".");
  return parts.length === 2 && parts[0] !== "" && parts[1] === PROFILE_EDITOR_PLUGIN_ID;
}

// src/shared/agent-profile/universe/profile-host.ts
function classifyProfileHost(workspace) {
  const target = profileWeightsTarget(workspace);
  if (!("scope" in target)) {
    return "local";
  }
  return target.reason === "no-workspace" ? "none" : target.reason;
}

// src/shared/agent-profile/default-agent-profiles.ts
var DEFAULT_AGENT_PROFILES = [
  {
    id: "orca-plan",
    name: "Plan only",
    group: "Orca",
    description: "Plans a change without editing: Claude starts in plan mode and asks before it acts.",
    permissionsNote: "Plan mode: no edits or commands until you approve the plan.",
    permissionMode: "plan"
  },
  {
    id: "orca-review",
    name: "Review (no edits)",
    group: "Orca",
    description: "Reviews code without editing files through Claude's edit tools.",
    permissionsNote: "Edit, Write and NotebookEdit are blocked; shell commands can still change files.",
    disallowedTools: ["Edit", "Write", "NotebookEdit"]
  }
];

// src/shared/agent-profile/agent-profile-display.ts
function readProfileText(value) {
  if (typeof value !== "string") {
    return void 0;
  }
  const text = value.trim();
  return text ? text : void 0;
}
function fieldsOf(profile) {
  const group = readProfileText(profile?.group);
  const description = readProfileText(profile?.description);
  const permissionsNote = readProfileText(profile?.permissionsNote);
  return {
    ...group === void 0 ? {} : { group },
    ...description === void 0 ? {} : { description },
    ...permissionsNote === void 0 ? {} : { permissionsNote }
  };
}
function agentProfileDisplayFields(entry, templates = DEFAULT_AGENT_PROFILES) {
  const own = fieldsOf(entry.profile);
  if (entry.origin !== "default" || entry.defaultState !== "outdated") {
    return own;
  }
  return {
    ...fieldsOf(templates.find((template) => template.id === entry.profile.id)),
    ...own
  };
}
function groupKey(label) {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}
function groupAgentProfileEntries(entries) {
  const named = /* @__PURE__ */ new Map();
  const unnamed = [];
  for (const entry of entries) {
    const label = agentProfileDisplayFields(entry).group;
    if (label === void 0) {
      unnamed.push(entry);
      continue;
    }
    const key = groupKey(label);
    const group = named.get(key);
    if (group) {
      group.entries.push(entry);
    } else {
      named.set(key, { key, label, entries: [entry] });
    }
  }
  const groups = [...named.values()].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return unnamed.length ? [...groups, { key: "", label: null, entries: unnamed }] : groups;
}

// src/shared/agent-profile/profile-context-weight.ts
var ESTIMATED_TOKENS_PER_MCP_SERVER = 3e3;
function profileLoadsPlugin(chosen, plugin) {
  if (plugin.required) {
    return true;
  }
  return chosen ? chosen.has(plugin.id) : plugin.enabled;
}
function weighProfileContext(profile, inventory, measurements) {
  const chosen = profile.enabledPlugins ? new Set(profile.enabledPlugins) : null;
  const installed = new Set(inventory.plugins.map((plugin) => plugin.id));
  const active = inventory.plugins.filter((plugin) => profileLoadsPlugin(chosen, plugin));
  const measuredPlugins = [];
  const pending = [];
  for (const plugin of active) {
    const tokens = measurements[plugin.id];
    if (tokens === void 0) {
      pending.push(plugin.id);
    } else {
      measuredPlugins.push({ id: plugin.id, tokens });
    }
  }
  const servers = [];
  const seen = /* @__PURE__ */ new Set();
  const addServer = (name, source) => {
    if (!seen.has(name)) {
      seen.add(name);
      servers.push({ name, source, tokens: ESTIMATED_TOKENS_PER_MCP_SERVER });
    }
  };
  if (profile.mcpServers) {
    for (const name of Object.keys(profile.mcpServers)) {
      addServer(name, "profile");
    }
  } else {
    for (const plugin of active) {
      for (const name of plugin.mcpServers) {
        addServer(`${plugin.name}:${name}`, "plugin");
      }
    }
    for (const name of inventory.workspaceMcpServers) {
      addServer(name, "workspace");
    }
    for (const server of inventory.accountMcpServers ?? []) {
      addServer(server.name, "account");
    }
  }
  return {
    measured: {
      tokens: measuredPlugins.reduce((sum, plugin) => sum + plugin.tokens, 0),
      plugins: measuredPlugins
    },
    estimated: {
      tokens: servers.reduce((sum, server) => sum + server.tokens, 0),
      mcpServers: servers
    },
    pending,
    unknownPlugins: [...chosen ?? []].filter((id) => !installed.has(id)),
    unmeasuredPluginDirs: profile.pluginDirs?.length ?? 0
  };
}

// src/shared/agent-profile/editor/agent-profile-switch-rows.ts
function pluginMeasurementStatus(id, reading) {
  if (reading.measurements[id] !== void 0) {
    return "measured";
  }
  if (reading.pending.includes(id)) {
    return "measuring";
  }
  return reading.failed.includes(id) ? "failed" : "none";
}

// src/shared/agent-profile/universe/profile-universe.ts
var nameOfPluginId = (id) => id.split("@")[0] || id;
function weighable(profile) {
  return {
    ...profile.enabledPlugins ? { enabledPlugins: profile.enabledPlugins } : {},
    ...profile.pluginDirs ? { pluginDirs: profile.pluginDirs } : {},
    ...profile.mcpServerNames ? { mcpServers: Object.fromEntries(profile.mcpServerNames.map((name) => [name, {}])) } : {}
  };
}
function buildProfile(entry, reading) {
  const { profile } = entry;
  const display = agentProfileDisplayFields(entry);
  const base = {
    id: profile.id,
    name: profile.name,
    origin: entry.origin,
    ...entry.defaultState ? { defaultState: entry.defaultState } : {},
    ...entry.shadowsLocal ? { shadowsLocal: true } : {},
    editable: entry.editability.kind === "editable",
    accountLinked: profile.accountId !== void 0,
    digest: entry.digest,
    ...display.description ? { description: display.description } : {},
    ...display.permissionsNote ? { permissionsNote: display.permissionsNote } : {},
    model: profile.model ?? null,
    permissionMode: profile.permissionMode ?? null,
    allowedTools: profile.allowedTools?.length ?? 0,
    disallowedTools: profile.disallowedTools?.length ?? 0,
    implicitPlugins: profile.enabledPlugins === void 0,
    mcpStrict: profile.mcpServerNames !== void 0,
    mcpServerNames: profile.mcpServerNames ?? [],
    unmeasuredPluginDirs: profile.pluginDirs?.length ?? 0
  };
  if (!reading) {
    return {
      ...base,
      tokens: null,
      lowerBound: false,
      unmeasured: 0,
      unknownPlugins: [],
      plugins: (profile.enabledPlugins ?? []).map((id) => ({
        id,
        name: nameOfPluginId(id),
        tokens: null,
        state: "unknown",
        synced: false
      })).sort(byName),
      switchesOff: null,
      mcp: null
    };
  }
  const weight = weighProfileContext(weighable(profile), reading.inventory, reading.measurements);
  const installed = new Map(reading.inventory.plugins.map((plugin) => [plugin.id, plugin]));
  const measuredTokens = new Map(
    weight.measured.plugins.map((plugin) => [plugin.id, plugin.tokens])
  );
  const activeIds = [...weight.measured.plugins.map((plugin) => plugin.id), ...weight.pending];
  const plugins = activeIds.map((id) => {
    const plugin = installed.get(id);
    const tokens = measuredTokens.get(id);
    const status = pluginMeasurementStatus(id, reading);
    return {
      id,
      name: plugin?.name ?? nameOfPluginId(id),
      tokens: tokens ?? null,
      state: tokens !== void 0 ? "measured" : status === "measuring" ? "pending" : status === "failed" ? "failed" : "unmeasurable",
      synced: plugin?.scope === "synced"
    };
  }).sort(byName);
  const chosen = profile.enabledPlugins ? new Set(profile.enabledPlugins) : null;
  return {
    ...base,
    tokens: {
      measured: weight.measured.tokens,
      estimated: weight.estimated.tokens,
      total: weight.measured.tokens + weight.estimated.tokens
    },
    lowerBound: plugins.some((plugin) => plugin.state === "pending"),
    unmeasured: plugins.filter(
      (plugin) => plugin.state === "failed" || plugin.state === "unmeasurable"
    ).length,
    unknownPlugins: weight.unknownPlugins,
    plugins,
    switchesOff: chosen ? reading.inventory.plugins.filter((plugin) => plugin.enabled && !profileLoadsPlugin(chosen, plugin)).map((plugin) => plugin.name).sort() : [],
    mcp: { count: weight.estimated.mcpServers.length, tokens: weight.estimated.tokens }
  };
}
function byName(a, b) {
  return a.name === b.name ? compare(a.id, b.id) : compare(a.name, b.name);
}
function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
var sumOrNull = (values) => values.some((value) => value === null) ? null : values.reduce((a, b) => a + (b ?? 0), 0);
function buildProfileUniverse(args) {
  const { reading } = args;
  const groups = groupAgentProfileEntries(args.entries);
  const built = groups.map((group) => ({
    group,
    profiles: group.entries.map((entry) => buildProfile(entry, reading))
  }));
  const countAll = /* @__PURE__ */ new Map();
  const countByRole = built.map(({ profiles }) => {
    const roleCounts = /* @__PURE__ */ new Map();
    for (const profile of profiles) {
      for (const plugin of profile.plugins) {
        countAll.set(plugin.id, (countAll.get(plugin.id) ?? 0) + 1);
        roleCounts.set(plugin.id, (roleCounts.get(plugin.id) ?? 0) + 1);
      }
    }
    return roleCounts;
  });
  const roles = built.map(({ group, profiles }, index) => {
    const completed = profiles.map((profile) => ({
      ...profile,
      plugins: profile.plugins.map((plugin) => {
        const sharedCount = countAll.get(plugin.id) ?? 1;
        return {
          ...plugin,
          sharedCount,
          sharedInRole: countByRole[index].get(plugin.id) ?? 1,
          shared: sharedCount >= 2
        };
      })
    }));
    return {
      key: group.key,
      label: group.label,
      tokens: sumOrNull(completed.map((profile) => profile.tokens?.total ?? null)),
      lowerBound: completed.some((profile) => profile.lowerBound),
      profiles: completed
    };
  });
  const names = /* @__PURE__ */ new Map();
  for (const role of roles) {
    for (const profile of role.profiles) {
      for (const plugin of profile.plugins) {
        names.set(plugin.id, plugin.name);
      }
    }
  }
  const sharedPlugins = [...countAll].filter(([, count]) => count >= 2).map(([id, count]) => ({ id, name: names.get(id) ?? nameOfPluginId(id), count })).sort(byName);
  return {
    roles,
    sharedPlugins,
    weighed: reading !== null,
    polling: roles.some(
      (role) => role.profiles.some((profile) => profile.plugins.some((plugin) => plugin.state === "pending"))
    )
  };
}

// src/shared/agent-profile/universe/universe-view.ts
function weightsNote(weights) {
  if (weights.status === "unavailable") {
    return { status: "unavailable", error: weights.error };
  }
  return "scope" in weights.target ? { status: "account-only", reason: weights.target.reason } : { status: "workspace" };
}
function buildUniverseView(args) {
  const { catalog, weights, workspace } = args;
  return {
    universe: buildProfileUniverse({
      entries: catalog.entries,
      reading: weights.status === "ready" ? weights.reading : null
    }),
    weights: weightsNote(weights),
    workspace: {
      label: workspace?.name ?? null,
      fingerprint: workspace ? args.fingerprint : null,
      host: classifyProfileHost(workspace)
    },
    warnings: catalog.warnings ?? []
  };
}

// src/cli/agent-profile-editor-client/universe-requests.ts
var START_TIMEOUT_MS = 9e4;
var PREFLIGHT_TIMEOUT_MS = 3e4;
var isStartAnswer = (value) => typeof value === "object" && value !== null && "ok" in value && (value.ok === true || value.ok === false && "code" in value && "message" in value);
var SKIP_REASONS = ["no_workspace", "unknown", "host_unsupported"];
var isFinding = (value) => typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" && "severity" in value && (value.severity === "error" || value.severity === "warning") && "message" in value && typeof value.message === "string" && "subject" in value && typeof value.subject === "string";
var isPreflightAnswer = (value) => typeof value === "object" && value !== null && "status" in value && (value.status === "checked" && "findings" in value && Array.isArray(value.findings) && value.findings.every(isFinding) || value.status === "skipped" && "reason" in value && typeof value.reason === "string" && SKIP_REASONS.includes(value.reason));
function createUniverseRequests(deps) {
  const starting = /* @__PURE__ */ new Set();
  let waitingEditorTarget = null;
  return {
    async read() {
      const snapshot = await deps.loadSnapshot();
      if (!snapshot.ok) {
        return snapshot;
      }
      const { workspace } = snapshot;
      return {
        ok: true,
        view: buildUniverseView({
          catalog: snapshot.catalog,
          weights: snapshot.weights,
          workspace,
          fingerprint: workspace ? await deps.fingerprintOf(workspace.id) : null
        })
      };
    },
    async start(request) {
      if (starting.has(request.profileId)) {
        return {
          ok: false,
          code: "start_in_progress",
          message: "This profile is already starting."
        };
      }
      starting.add(request.profileId);
      try {
        const workspaceId = await deps.focusedWorkspaceId();
        if (workspaceId === null) {
          return {
            ok: false,
            code: "no_workspace",
            message: "Open a workspace to start a profile in it."
          };
        }
        if (await deps.fingerprintOf(workspaceId) !== request.fingerprint) {
          return {
            ok: false,
            code: "workspace_changed",
            message: "Another workspace is focused now. The map is redrawn for it; start again."
          };
        }
        try {
          const answer = await deps.callRuntime(
            "claudePlugins.profileStart",
            { workspaceId, profileId: request.profileId, expectedDigest: request.expectedDigest },
            START_TIMEOUT_MS
          );
          if (!isStartAnswer(answer)) {
            return {
              ok: false,
              code: "runtime_failed",
              message: "Orca sent an unreadable answer.",
              error: { kind: "failed" }
            };
          }
          return answer;
        } catch (error) {
          return {
            ok: false,
            code: "runtime_failed",
            message: "Orca could not start the profile.",
            error: deps.failureOf(error)
          };
        }
      } finally {
        starting.delete(request.profileId);
      }
    },
    /** What the start would find wrong, before the press; same workspace check as the start. */
    async preflight(request) {
      const workspaceId = await deps.focusedWorkspaceId();
      if (workspaceId === null) {
        return { status: "skipped", reason: "no_workspace" };
      }
      if (await deps.fingerprintOf(workspaceId) !== request.fingerprint) {
        return { status: "skipped", reason: "workspace_changed" };
      }
      try {
        const answer = await deps.callRuntime(
          "claudePlugins.profilePreflight",
          { workspaceId, profileId: request.profileId },
          PREFLIGHT_TIMEOUT_MS
        );
        return isPreflightAnswer(answer) ? answer : { status: "unavailable", error: { kind: "failed" } };
      } catch (error) {
        return { status: "unavailable", error: deps.failureOf(error) };
      }
    },
    async openEditor(request) {
      waitingEditorTarget = request.profileId;
      const opened = await deps.openEditorPanel().catch(() => false);
      deps.announceEditorTarget(request.profileId);
      return { ok: true, opened };
    },
    /**
     * The editor asks once when it opens or hears the announcement; a target is handed out once.
     * Orca's waiting target (from the start picker) is always taken, so it cannot surface later;
     * the map's own target wins when both wait.
     */
    async takeEditorTarget() {
      const own = waitingEditorTarget;
      waitingEditorTarget = null;
      const host = await deps.takeHostEditorTarget().catch(() => null);
      return { profileId: own ?? host };
    }
  };
}

// src/cli/agent-profile-editor-client/workspace-fingerprint.ts
import { createHmac, randomBytes } from "node:crypto";
var WORKSPACE_FINGERPRINT_KEY = "workspaceFingerprintKey";
var KEY_PATTERN = /^[0-9a-f]{64}$/;
var LABEL = "agent-profile-editor/workspace-fingerprint/v1\n";
var SHORT_LIVED = "Workspace fingerprints last only as long as this worker:";
var SECOND_LOOK_MS = 200;
var randomKey = () => randomBytes(32).toString("hex");
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var storedKey = (value) => typeof value === "string" && KEY_PATTERN.test(value) ? value : null;
function createWorkspaceFingerprints(deps) {
  const newKey = deps.newKey ?? randomKey;
  const pause = deps.pause ?? sleep;
  let key = null;
  async function loadKey() {
    let stored;
    try {
      stored = storedKey(await deps.store.get());
      if (stored === null) {
        await pause(SECOND_LOOK_MS);
        stored = storedKey(await deps.store.get());
      }
    } catch {
      deps.log?.(`${SHORT_LIVED} the plugin storage could not be read.`);
      return newKey();
    }
    if (stored !== null) {
      return stored;
    }
    const fresh = newKey();
    try {
      await deps.store.set(fresh);
    } catch {
      deps.log?.(`${SHORT_LIVED} the plugin storage could not be written.`);
    }
    return fresh;
  }
  return async (workspaceId) => {
    key ??= loadKey();
    return createHmac("sha256", Buffer.from(await key, "hex")).update(LABEL + workspaceId).digest("hex").slice(0, 32);
  };
}

// fork-plugins/agent-profile-editor/src/worker.ts
var CATALOG_TIMEOUT_MS = 15e3;
var SAVE_TIMEOUT_MS = 15e3;
var WEIGHTS_TIMEOUT_MS = 3e4;
var USAGE_TIMEOUT_MS = 6e4;
var PLUGIN_LIST_TIMEOUT_MS = 15e3;
var TAKE_TARGET_TIMEOUT_MS = 5e3;
var MCP_COPIES_TIMEOUT_MS = 3e4;
async function focusedWorkspace(orca) {
  try {
    const context = await orca.host.call("workspace.readContext");
    if (!context?.workspaceId) {
      return null;
    }
    const { workspaces } = await orca.host.call("workspace.list");
    return workspaces.find((row) => row.id === context.workspaceId) ?? null;
  } catch {
    return null;
  }
}
function slimReading(reading) {
  return {
    ...reading,
    inventory: {
      workspaceMcpServers: reading.inventory.workspaceMcpServers,
      // Without it the editor offers no workspace server for a copy.
      approvedWorkspaceMcpServers: reading.inventory.approvedWorkspaceMcpServers ?? [],
      accountMcpServers: reading.inventory.accountMcpServers ?? [],
      plugins: reading.inventory.plugins.map(
        ({ id, name, scope, enabled, required, mcpServers }) => ({
          id,
          name,
          scope,
          enabled,
          ...required ? { required } : {},
          mcpServers
        })
      )
    }
  };
}
async function readWeights(workspace) {
  const target = profileWeightsTarget(workspace);
  try {
    const reading = await callRuntime(
      "claudePlugins.weights",
      target.params,
      WEIGHTS_TIMEOUT_MS
    );
    return { status: "ready", reading: slimReading(reading), target };
  } catch (error) {
    return { status: "unavailable", error: failureFromRuntimeError(error), target };
  }
}
async function readMcpCopies(target) {
  try {
    const answer = await callRuntime(
      "claudePlugins.profileEditorMcpCopies",
      target.params,
      MCP_COPIES_TIMEOUT_MS
    );
    return {
      status: "ready",
      stale: answer.stale,
      ...answer.changedKeys ? { changedKeys: answer.changedKeys } : {}
    };
  } catch {
    return { status: "unavailable" };
  }
}
var isRecord2 = (value) => typeof value === "object" && value !== null;
var stringsOf = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
var namesOf = (value) => Array.isArray(value) ? value.flatMap(
  (item) => isRecord2(item) && typeof item.name === "string" ? [{ name: item.name }] : []
) : [];
function sliceRuns(report) {
  const runs = isRecord2(report) && Array.isArray(report.runs) ? report.runs : [];
  return runs.filter(isRecord2).map((run) => ({
    profileId: typeof run.profileId === "string" ? run.profileId : "",
    ist: isRecord2(run.ist) ? { plugins: stringsOf(run.ist.plugins) } : null,
    usage: isRecord2(run.usage) ? {
      skills: namesOf(run.usage.skills),
      subagents: namesOf(run.usage.subagents),
      mcpServers: stringsOf(run.usage.mcpServers)
    } : null
  }));
}
async function loadSnapshot(orca, withMcpCopies = false) {
  const workspace = await focusedWorkspace(orca);
  const [catalog, weights, mcpCopies] = await Promise.all([
    callRuntime(
      "claudePlugins.profileEditorCatalog",
      {},
      CATALOG_TIMEOUT_MS
    ).then(
      (value) => ({ ok: true, value }),
      (error) => ({ ok: false, error: failureFromRuntimeError(error) })
    ),
    readWeights(workspace),
    withMcpCopies ? readMcpCopies(profileWeightsTarget(workspace)) : null
  ]);
  if (!catalog.ok) {
    return { ok: false, error: catalog.error };
  }
  return {
    ok: true,
    snapshot: {
      catalog: catalog.value,
      weights,
      workspaceName: workspace?.name ?? null,
      ...mcpCopies ? { mcpCopies } : {}
    },
    workspace
  };
}
async function openEditorPanel() {
  const list = await callRuntime(
    "plugins.list",
    {},
    PLUGIN_LIST_TIMEOUT_MS
  );
  const key = list.find((entry) => isProfileEditorPluginKey(entry.pluginKey))?.pluginKey;
  if (!key) {
    return false;
  }
  await callRuntime(
    "plugins.open",
    { pluginKey: key, panelId: PROFILE_EDITOR_PANEL_ID },
    PLUGIN_LIST_TIMEOUT_MS
  );
  return true;
}
function activate(orca) {
  orca.panels.handle("editor.snapshot", async () => {
    const loaded = await loadSnapshot(orca, true);
    return loaded.ok ? { ok: true, snapshot: loaded.snapshot } : loaded;
  });
  orca.panels.handle("editor.weights", async () => readWeights(await focusedWorkspace(orca)));
  orca.panels.handle("editor.usage", async () => {
    try {
      const report = await callRuntime(
        "usage.call",
        { method: "claudeUsage:getProfileLoadout" },
        USAGE_TIMEOUT_MS
      );
      return { status: "ready", runs: sliceRuns(report) };
    } catch {
      return { status: "unavailable" };
    }
  });
  orca.panels.handle("editor.save", async (request) => {
    try {
      const refused = await refuseForeignMcpFolders(
        request,
        async () => (await orca.host.call("workspace.list")).workspaces
      );
      if (refused) {
        return { ok: true, result: refused };
      }
      const result = await callRuntime(
        "claudePlugins.profileEditorSave",
        request,
        SAVE_TIMEOUT_MS
      );
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: failureFromRuntimeError(error) };
    }
  });
  orca.panels.handle("editor.resetDefault", async ({ id }) => {
    try {
      const result = await callRuntime(
        "claudePlugins.profileEditorResetDefault",
        { id },
        SAVE_TIMEOUT_MS
      );
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: failureFromRuntimeError(error) };
    }
  });
  const universe = createUniverseRequests({
    loadSnapshot: async () => {
      const loaded = await loadSnapshot(orca);
      return loaded.ok ? {
        ok: true,
        catalog: loaded.snapshot.catalog,
        weights: loaded.snapshot.weights,
        workspace: loaded.workspace
      } : loaded;
    },
    focusedWorkspaceId: async () => (await focusedWorkspace(orca))?.id ?? null,
    // The key stays in the plugin's storage and this worker; panels only get fingerprints.
    fingerprintOf: createWorkspaceFingerprints({
      store: {
        get: () => orca.storage.get(WORKSPACE_FINGERPRINT_KEY),
        set: (key) => orca.storage.set(WORKSPACE_FINGERPRINT_KEY, key)
      },
      log: (message) => orca.log(message)
    }),
    callRuntime,
    failureOf: failureFromRuntimeError,
    openEditorPanel,
    announceEditorTarget: (profileId) => orca.panels.post("editor.focusProfile", { profileId }),
    takeHostEditorTarget: async () => {
      const taken = await callRuntime(
        "claudePlugins.profileEditorTakeTarget",
        {},
        TAKE_TARGET_TIMEOUT_MS
      );
      return typeof taken?.profileId === "string" ? taken.profileId : null;
    }
  });
  orca.panels.handle("universe.read", () => universe.read());
  orca.panels.handle("universe.start", (request) => universe.start(request));
  orca.panels.handle("universe.preflight", (request) => universe.preflight(request));
  orca.panels.handle("universe.openEditor", (request) => universe.openEditor(request));
  orca.panels.handle("editor.takeTarget", () => universe.takeEditorTarget());
}
export {
  activate as default
};
