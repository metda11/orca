// Built from src/universe-panel.check.ts by build.mjs. Do not edit.

// fork-plugins/agent-profile-editor/src/universe-panel.check.ts
import { defineCheck } from "orca/testing";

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
function agentProfileDisplayFields(entry2, templates = DEFAULT_AGENT_PROFILES) {
  const own = fieldsOf(entry2.profile);
  if (entry2.origin !== "default" || entry2.defaultState !== "outdated") {
    return own;
  }
  return {
    ...fieldsOf(templates.find((template) => template.id === entry2.profile.id)),
    ...own
  };
}
function groupKey(label) {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}
function groupAgentProfileEntries(entries) {
  const named = /* @__PURE__ */ new Map();
  const unnamed = [];
  for (const entry2 of entries) {
    const label = agentProfileDisplayFields(entry2).group;
    if (label === void 0) {
      unnamed.push(entry2);
      continue;
    }
    const key = groupKey(label);
    const group = named.get(key);
    if (group) {
      group.entries.push(entry2);
    } else {
      named.set(key, { key, label, entries: [entry2] });
    }
  }
  const groups = [...named.values()].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return unnamed.length ? [...groups, { key: "", label: null, entries: unnamed }] : groups;
}

// src/shared/agent-profile/profile-context-weight.ts
var ESTIMATED_TOKENS_PER_MCP_SERVER = 3e3;
function profileLoadsPlugin(chosen, plugin2) {
  if (plugin2.required) {
    return true;
  }
  return chosen ? chosen.has(plugin2.id) : plugin2.enabled;
}
function weighProfileContext(profile, inventory, measurements) {
  const chosen = profile.enabledPlugins ? new Set(profile.enabledPlugins) : null;
  const installed = new Set(inventory.plugins.map((plugin2) => plugin2.id));
  const active = inventory.plugins.filter((plugin2) => profileLoadsPlugin(chosen, plugin2));
  const measuredPlugins = [];
  const pending = [];
  for (const plugin2 of active) {
    const tokens = measurements[plugin2.id];
    if (tokens === void 0) {
      pending.push(plugin2.id);
    } else {
      measuredPlugins.push({ id: plugin2.id, tokens });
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
    for (const plugin2 of active) {
      for (const name of plugin2.mcpServers) {
        addServer(`${plugin2.name}:${name}`, "plugin");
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
      tokens: measuredPlugins.reduce((sum, plugin2) => sum + plugin2.tokens, 0),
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
function buildProfile(entry2, reading) {
  const { profile } = entry2;
  const display = agentProfileDisplayFields(entry2);
  const base = {
    id: profile.id,
    name: profile.name,
    origin: entry2.origin,
    ...entry2.defaultState ? { defaultState: entry2.defaultState } : {},
    ...entry2.shadowsLocal ? { shadowsLocal: true } : {},
    editable: entry2.editability.kind === "editable",
    accountLinked: profile.accountId !== void 0,
    digest: entry2.digest,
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
  const installed = new Map(reading.inventory.plugins.map((plugin2) => [plugin2.id, plugin2]));
  const measuredTokens = new Map(
    weight.measured.plugins.map((plugin2) => [plugin2.id, plugin2.tokens])
  );
  const activeIds = [...weight.measured.plugins.map((plugin2) => plugin2.id), ...weight.pending];
  const plugins = activeIds.map((id) => {
    const plugin2 = installed.get(id);
    const tokens = measuredTokens.get(id);
    const status = pluginMeasurementStatus(id, reading);
    return {
      id,
      name: plugin2?.name ?? nameOfPluginId(id),
      tokens: tokens ?? null,
      state: tokens !== void 0 ? "measured" : status === "measuring" ? "pending" : status === "failed" ? "failed" : "unmeasurable",
      synced: plugin2?.scope === "synced"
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
    lowerBound: plugins.some((plugin2) => plugin2.state === "pending"),
    unmeasured: plugins.filter(
      (plugin2) => plugin2.state === "failed" || plugin2.state === "unmeasurable"
    ).length,
    unknownPlugins: weight.unknownPlugins,
    plugins,
    switchesOff: chosen ? reading.inventory.plugins.filter((plugin2) => plugin2.enabled && !profileLoadsPlugin(chosen, plugin2)).map((plugin2) => plugin2.name).sort() : [],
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
    profiles: group.entries.map((entry2) => buildProfile(entry2, reading))
  }));
  const countAll = /* @__PURE__ */ new Map();
  const countByRole = built.map(({ profiles }) => {
    const roleCounts = /* @__PURE__ */ new Map();
    for (const profile of profiles) {
      for (const plugin2 of profile.plugins) {
        countAll.set(plugin2.id, (countAll.get(plugin2.id) ?? 0) + 1);
        roleCounts.set(plugin2.id, (roleCounts.get(plugin2.id) ?? 0) + 1);
      }
    }
    return roleCounts;
  });
  const roles = built.map(({ group, profiles }, index) => {
    const completed = profiles.map((profile) => ({
      ...profile,
      plugins: profile.plugins.map((plugin2) => {
        const sharedCount = countAll.get(plugin2.id) ?? 1;
        return {
          ...plugin2,
          sharedCount,
          sharedInRole: countByRole[index].get(plugin2.id) ?? 1,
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
      for (const plugin2 of profile.plugins) {
        names.set(plugin2.id, plugin2.name);
      }
    }
  }
  const sharedPlugins = [...countAll].filter(([, count]) => count >= 2).map(([id, count]) => ({ id, name: names.get(id) ?? nameOfPluginId(id), count })).sort(byName);
  return {
    roles,
    sharedPlugins,
    weighed: reading !== null,
    polling: roles.some(
      (role) => role.profiles.some((profile) => profile.plugins.some((plugin2) => plugin2.state === "pending"))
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

// fork-plugins/agent-profile-editor/src/universe-panel.check.ts
var plugin = (id, mcpServers = [], scope = "user") => ({
  id,
  name: id.split("@")[0],
  scope,
  enabled: true,
  mcpServers
});
var READING = {
  inventory: {
    plugins: [
      plugin("lean@m"),
      plugin("fat@m", ["db"]),
      plugin("docs@m"),
      plugin("review@m"),
      plugin("org@synced", ["wiki"], "synced")
    ],
    workspaceMcpServers: ["repo"]
  },
  measurements: {
    "lean@m": 800,
    "fat@m": 5200,
    "docs@m": 1500,
    "review@m": 2400,
    "org@synced": 900
  },
  pending: [],
  failed: []
};
var entry = (id, name, group, plugins, extra = {}) => ({
  origin: extra.origin ?? "local",
  editability: extra.editability ?? { kind: "editable" },
  digest: `digest-${id}`,
  profile: {
    id,
    name,
    description: `${name} loads ${plugins.length} plugin${plugins.length === 1 ? "" : "s"}.`,
    ...group ? { group } : {},
    enabledPlugins: plugins,
    ...extra.mcp ? { mcpServerNames: extra.mcp } : {},
    ...extra.accountId ? { accountId: extra.accountId } : {},
    ...extra.permissionMode ? { permissionMode: extra.permissionMode } : {}
  }
});
var ENTRIES = [
  entry("dev-lean", "Dev lean", "Development", ["lean@m", "docs@m"]),
  entry("dev-full", "Dev full", "Development", ["lean@m", "fat@m", "docs@m"], { mcp: ["db"] }),
  // An explicit `default` asks; the others take Orca's own permission (#146).
  entry("reviewer", "Reviewer", "Review", ["review@m", "docs@m"], { permissionMode: "default" }),
  entry("team", "Team standard", "Review", ["review@m"], {
    origin: "central",
    editability: { kind: "copy-only", reason: "central" }
  }),
  entry("linked", "Account linked", void 0, ["lean@m"], { accountId: "acc-1" }),
  entry("plain", "Plain", void 0, [])
];
var LOCAL = { params: { cwd: "/work/repo" } };
function read(options = {}) {
  const workspace = options.workspace === void 0 ? { id: "ws-1", name: "repo", path: "/work/repo", hostId: "local" } : options.workspace;
  return {
    ok: true,
    view: buildUniverseView({
      catalog: {
        entries: options.entries ?? ENTRIES,
        takenIds: [],
        ...options.warnings ? { warnings: options.warnings } : {}
      },
      weights: options.weights ?? { status: "ready", reading: READING, target: LOCAL },
      workspace,
      fingerprint: workspace ? `fp-${workspace.id}` : null
    })
  };
}
var stubs = (answer) => ({
  requests: {
    "universe.read": typeof answer === "function" ? answer : () => answer,
    "universe.start": () => ({ ok: true }),
    "universe.preflight": () => ({ status: "checked", findings: [] }),
    "universe.openEditor": () => ({ ok: true, opened: true })
  }
});
var THREE_PER_ROLE = [
  entry("plan", "Plan only", "Orca", ["org@synced", "lean@m"], { mcp: ["db", "wiki", "repo"] }),
  entry("review", "Review (no edits)", "Orca", ["org@synced", "lean@m"], {
    mcp: ["db", "wiki", "repo"]
  }),
  entry("live", "Live check plan", "Orca", ["org@synced"], { mcp: ["db", "wiki"] })
];
var universe_panel_check_default = defineCheck({
  mixed: stubs(read()),
  "three-per-role": stubs(read({ entries: THREE_PER_ROLE })),
  measuring: stubs(
    read({
      weights: {
        status: "ready",
        reading: {
          ...READING,
          measurements: { "lean@m": 800 },
          pending: ["fat@m", "docs@m", "review@m", "org@synced"]
        },
        target: LOCAL
      }
    })
  ),
  "account-only-ssh": stubs(
    read({
      workspace: { id: "ws-2", name: "remote", path: "/srv/repo", hostId: "ssh:box" },
      weights: {
        status: "ready",
        reading: READING,
        target: { params: {}, scope: "account-only", reason: "ssh" }
      }
    })
  ),
  "no-workspace": stubs(
    read({
      workspace: null,
      weights: {
        status: "ready",
        reading: READING,
        target: { params: {}, scope: "account-only", reason: "no-workspace" }
      }
    })
  ),
  "weights-unavailable": stubs(
    read({
      weights: { status: "unavailable", error: { kind: "timeout" }, target: LOCAL }
    })
  ),
  empty: stubs(read({ entries: [] })),
  "central-warnings": stubs(
    read({
      warnings: [
        { code: "central_folder_writable_by_others", path: "/srv/team-profiles" },
        { code: "central_profile_invalid", file: "broken.json" },
        { code: "central_profile_duplicate_id", file: "team-copy.json", id: "team" }
      ]
    })
  ),
  "central-unreadable": stubs(
    read({
      entries: [],
      warnings: [{ code: "central_folder_unreadable", path: "//share/team-profiles" }]
    })
  ),
  "runtime-down": stubs({ ok: false, error: { kind: "runtime_unavailable" } }),
  "method-missing": stubs({ ok: false, error: { kind: "refused", detail: "method_not_found" } })
});
export {
  universe_panel_check_default as default
};
