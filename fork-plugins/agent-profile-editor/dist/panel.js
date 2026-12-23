// Built from src/panel.tsx by build.mjs. Do not edit.

// fork-plugins/agent-profile-editor/src/orca-api.ts
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  EmptyState,
  env,
  Field,
  Heading,
  Input,
  KeyValue,
  List,
  ListItem,
  on,
  plugin,
  Progress,
  read,
  Row,
  Select,
  Separator,
  set,
  Spinner,
  Stack,
  Switch,
  Table,
  Text,
  Textarea,
  update
} from "orca";

// src/shared/agent-profile/loadout/claude-loadout-compare.ts
function normalizeMcpServerKey(name) {
  return name.replace(/[^A-Za-z0-9_-]/g, "_");
}
function pluginNameOf(pluginId) {
  const at = pluginId.lastIndexOf("@");
  return at > 0 ? pluginId.slice(0, at) : pluginId;
}

// src/shared/agent-profile/editor/agent-profile-unused-tips.ts
var MIN_RUNS_FOR_UNUSED_TIP = 3;
var mcpPrefixOf = (pluginId) => `plugin_${normalizeMcpServerKey(pluginNameOf(pluginId))}_`;
function unusedPluginTips(report, scope) {
  const runs = report.runs.filter(
    (run) => scope.profileIds.includes(run.profileId) && run.ist !== null && run.usage !== null
  );
  const byPrefixLength = [...scope.pluginIds].sort(
    (a, b) => mcpPrefixOf(b).length - mcpPrefixOf(a).length
  );
  const tips = {};
  for (const id of scope.pluginIds) {
    const name = pluginNameOf(id);
    const offered = runs.filter((run) => run.ist?.plugins.includes(name));
    if (offered.length < MIN_RUNS_FOR_UNUSED_TIP) {
      continue;
    }
    const used = offered.some((run) => {
      const usage = run.usage;
      if (!usage) {
        return false;
      }
      return usage.skills.some((entry) => entry.name.startsWith(`${name}:`)) || usage.subagents.some((entry) => entry.name.startsWith(`${name}:`)) || usage.mcpServers.some(
        (key) => byPrefixLength.find((other) => key.startsWith(mcpPrefixOf(other))) === id
      );
    });
    if (!used) {
      tips[id] = { runs: offered.length };
    }
  }
  return tips;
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

// src/shared/agent-profile/claude-profile-files.ts
var PROFILE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
function isSafeAgentProfileId(id) {
  return PROFILE_ID_PATTERN.test(id);
}

// src/shared/agent-profile/editor/agent-profile-copy.ts
var MAX_ID_LENGTH = 64;
function slugOf(base) {
  if (isSafeAgentProfileId(base)) {
    return base;
  }
  const folded = base.replace(/ä/gi, (c) => c === "\xE4" ? "ae" : "Ae").replace(/ö/gi, (c) => c === "\xF6" ? "oe" : "Oe").replace(/ü/gi, (c) => c === "\xFC" ? "ue" : "Ue").replace(/ß/g, "ss").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  return folded || "profile";
}
function freshAgentProfileId(base, taken, suffix) {
  const slug = slugOf(base);
  for (let n = 1; ; n += 1) {
    const tail = `${suffix ? `-${suffix}` : ""}${n === 1 ? "" : `-${n}`}`;
    const candidate = `${slug.slice(0, MAX_ID_LENGTH - tail.length)}${tail}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}
function copyAgentProfileForEditing(source, takenIds2) {
  const { accountId: _accountId, ...rest } = structuredClone(source);
  return {
    ...rest,
    id: freshAgentProfileId(source.id, takenIds2, "copy"),
    name: `${source.name} (copy)`
  };
}

// src/shared/agent-profile/editor/agent-profile-draft.ts
var unique = (values) => [...new Set(values)];
function trimmedOrUndefined(value) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : void 0;
}
function draftFromProfile(profile) {
  return {
    id: profile.id,
    name: profile.name,
    ...profile.group === void 0 ? {} : { group: profile.group },
    ...profile.description === void 0 ? {} : { description: profile.description },
    ...profile.permissionsNote === void 0 ? {} : { permissionsNote: profile.permissionsNote },
    enabledPlugins: profile.enabledPlugins ? [...profile.enabledPlugins] : null,
    mcpServerNames: profile.mcpServerNames ? [...profile.mcpServerNames] : null,
    pluginDirs: [...profile.pluginDirs ?? []],
    profileMcpServerNames: [...profile.mcpServerNames ?? []]
  };
}
function newAgentProfileDraft(name, takenIds2) {
  return {
    id: freshAgentProfileId(name, takenIds2),
    name,
    enabledPlugins: null,
    mcpServerNames: null,
    pluginDirs: [],
    profileMcpServerNames: []
  };
}
function chosenSources(names, sources) {
  if (!sources) {
    return void 0;
  }
  const picked = (names ?? []).filter((name) => Object.hasOwn(sources, name));
  return picked.length > 0 ? Object.fromEntries(picked.map((name) => [name, sources[name]])) : void 0;
}
function normalizeEditorFields(fields) {
  const group = trimmedOrUndefined(fields.group);
  const description = trimmedOrUndefined(fields.description);
  const permissionsNote = trimmedOrUndefined(fields.permissionsNote);
  const mcpServerNames = fields.mcpServerNames ? unique(fields.mcpServerNames) : null;
  const mcpServerSources = chosenSources(mcpServerNames, fields.mcpServerSources);
  const mcpServerRecopy = unique(fields.mcpServerRecopy ?? []).filter(
    (name) => mcpServerSources !== void 0 && Object.hasOwn(mcpServerSources, name)
  );
  return {
    name: fields.name.trim(),
    ...group === void 0 ? {} : { group },
    ...description === void 0 ? {} : { description },
    ...permissionsNote === void 0 ? {} : { permissionsNote },
    enabledPlugins: fields.enabledPlugins ? unique(fields.enabledPlugins) : null,
    mcpServerNames,
    ...mcpServerSources ? { mcpServerSources } : {},
    ...mcpServerRecopy.length > 0 ? { mcpServerRecopy } : {}
  };
}
function editorFieldsOf(draft) {
  const own = new Set(draft.profileMcpServerNames);
  const recopy = (draft.mcpServerRecopy ?? []).filter((name) => own.has(name));
  const kept = new Set(recopy);
  const sources = draft.mcpServerSources ? Object.fromEntries(
    Object.entries(draft.mcpServerSources).filter(([name]) => !own.has(name) || kept.has(name))
  ) : void 0;
  return normalizeEditorFields({
    name: draft.name,
    group: draft.group,
    description: draft.description,
    permissionsNote: draft.permissionsNote,
    enabledPlugins: draft.enabledPlugins,
    mcpServerNames: draft.mcpServerNames,
    mcpServerSources: sources,
    mcpServerRecopy: recopy
  });
}
function comparable(draft) {
  const fields = editorFieldsOf(draft);
  const sources = fields.mcpServerSources ?? {};
  return JSON.stringify([
    fields.name,
    fields.group ?? null,
    fields.description ?? null,
    fields.permissionsNote ?? null,
    fields.enabledPlugins ? [...fields.enabledPlugins].sort() : null,
    fields.mcpServerNames ? [...fields.mcpServerNames].sort() : null,
    Object.keys(sources).sort().map((name) => [name, sources[name]]),
    [...fields.mcpServerRecopy ?? []].sort()
  ]);
}
function isAgentProfileDraftDirty(base, draft) {
  return comparable(base) !== comparable(draft);
}
function togglePluginInDraft(draft, inventory, id, on2) {
  const current = draft.enabledPlugins ?? inventory.plugins.filter((plugin2) => plugin2.enabled).map((plugin2) => plugin2.id);
  const next = on2 ? unique([...current, id]) : current.filter((entry) => entry !== id);
  return { ...draft, enabledPlugins: next };
}
function resetPluginsToClaudeDefault(draft) {
  return { ...draft, enabledPlugins: null };
}
function setStrictMcpScope(draft, stash, on2) {
  if (on2) {
    return {
      draft: { ...draft, mcpServerNames: draft.mcpServerNames ?? [...stash ?? []] },
      stash: null
    };
  }
  return {
    draft: { ...draft, mcpServerNames: null },
    stash: draft.mcpServerNames ? [...draft.mcpServerNames] : stash ? [...stash] : null
  };
}
function toggleMcpServerInDraft(draft, name, on2, source) {
  if (draft.mcpServerNames === null) {
    return draft;
  }
  const own = draft.profileMcpServerNames.includes(name);
  const known = draft.mcpServerSources?.[name];
  if (!own && !known && !(on2 && source)) {
    return draft;
  }
  const names = on2 ? unique([...draft.mcpServerNames, name]) : draft.mcpServerNames.filter((entry) => entry !== name);
  if (own) {
    return { ...draft, mcpServerNames: names };
  }
  const { [name]: _dropped, ...others } = draft.mcpServerSources ?? {};
  const keep = on2 ? known ?? source : known?.kind === "new" ? known : void 0;
  return {
    ...draft,
    mcpServerNames: names,
    mcpServerSources: keep ? { ...others, [name]: keep } : others
  };
}
function addNewMcpServerToDraft(draft, name, config) {
  if (draft.mcpServerNames === null || draft.profileMcpServerNames.includes(name)) {
    return draft;
  }
  return {
    ...draft,
    mcpServerNames: unique([...draft.mcpServerNames, name]),
    mcpServerSources: { ...draft.mcpServerSources, [name]: { kind: "new", config } }
  };
}
function draftBaseState(persisted, entries) {
  if (persisted.baseId === null) {
    return "current";
  }
  const entry = entries.find((candidate) => candidate.profile.id === persisted.baseId);
  if (!entry) {
    return "gone";
  }
  return entry.digest === persisted.baseDigest ? "current" : "changed";
}
function weighableProfile(draft) {
  return {
    ...draft.enabledPlugins ? { enabledPlugins: draft.enabledPlugins } : {},
    pluginDirs: draft.pluginDirs,
    ...draft.mcpServerNames ? { mcpServers: Object.fromEntries(draft.mcpServerNames.map((name) => [name, {}])) } : {}
  };
}

// src/shared/agent-profile/editor/agent-profile-new-mcp-server.ts
var NEW_MCP_SERVER_TYPES = ["stdio", "http", "sse"];
var EMPTY_NEW_MCP_SERVER_FORM = {
  name: "",
  type: "stdio",
  command: "",
  args: "",
  env: "",
  url: "",
  headers: ""
};
var MAX_TEXT = 2e3;
var MAX_ENTRIES = 50;
var SERVER_NAME = /^[A-Za-z0-9_-]{1,64}$/;
var ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
var HEADER_NAME = /^[A-Za-z0-9-]{1,100}$/;
var ENV_VALUE = /^\$\{[A-Za-z_][A-Za-z0-9_]{0,127}\}$/;
var HEADER_VALUE = /^(?:[A-Za-z]{1,20} )?\$\{[A-Za-z_][A-Za-z0-9_]{0,127}\}$/;
var SECRET_NAME_END = /(?:token|secret|password|passwd|apikey|accesskey|privatekey|credentials?|signature)$/;
var SECRET_NAMES = /* @__PURE__ */ new Set(["key", "sig", "pwd", "auth"]);
var FLAG = /^--?([A-Za-z][A-Za-z0-9_.-]*)(?:=([\s\S]*))?$/;
function isSafeMcpServerName(name) {
  return SERVER_NAME.test(name);
}
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isText = (value) => typeof value === "string" && value.length <= MAX_TEXT;
function onlyKeys(value, keys) {
  return Object.keys(value).every((key) => keys.includes(key));
}
function referenceMap(value, name, reference) {
  if (!isRecord(value)) {
    return null;
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_ENTRIES) {
    return null;
  }
  for (const [key, text] of entries) {
    if (!name.test(key) || typeof text !== "string" || !reference.test(text)) {
      return null;
    }
  }
  return Object.fromEntries(entries.map(([key, text]) => [key, String(text)]));
}
function isSecretName(name) {
  const plain = name.toLowerCase().replace(/[-_.]/g, "");
  return SECRET_NAMES.has(plain) || SECRET_NAME_END.test(plain);
}
var isWrittenOut = (value) => value !== void 0 && value !== "" && !ENV_VALUE.test(value);
function argsHoldSecret(args) {
  return args.some((arg, index) => {
    const flag = FLAG.exec(arg);
    if (!flag || !isSecretName(flag[1])) {
      return false;
    }
    const next = args[index + 1];
    return isWrittenOut(flag[2] ?? (next?.startsWith("-") ? void 0 : next));
  });
}
function urlProblem(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "invalid";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "invalid";
  }
  if (parsed.username || parsed.password) {
    return "credentials";
  }
  for (const [key, value] of parsed.searchParams) {
    if (isSecretName(key) && isWrittenOut(value)) {
      return "credentials";
    }
  }
  return null;
}
function checkNewMcpServerConfig(value) {
  if (!isRecord(value)) {
    return null;
  }
  if (value.type === "stdio") {
    const { command, args, env: env2 } = value;
    if (!onlyKeys(value, ["type", "command", "args", "env"]) || !isText(command)) {
      return null;
    }
    if (!command.trim() || !Array.isArray(args) || args.length > MAX_ENTRIES) {
      return null;
    }
    if (!args.every(isText) || argsHoldSecret(args)) {
      return null;
    }
    const checkedEnv = referenceMap(env2, ENV_NAME, ENV_VALUE);
    return checkedEnv ? { type: "stdio", command, args: [...args], env: checkedEnv } : null;
  }
  if (value.type === "http" || value.type === "sse") {
    const { url, headers } = value;
    if (!onlyKeys(value, ["type", "url", "headers"]) || !isText(url) || urlProblem(url) !== null) {
      return null;
    }
    const checkedHeaders = referenceMap(headers, HEADER_NAME, HEADER_VALUE);
    return checkedHeaders ? { type: value.type, url, headers: checkedHeaders } : null;
  }
  return null;
}
var lines = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
function parsePairs(text, separator, name, reference) {
  const pairs = {};
  for (const line of lines(text)) {
    const at = line.indexOf(separator);
    const key = at > 0 ? line.slice(0, at).trim() : "";
    const value = at > 0 ? line.slice(at + 1).trim() : "";
    if (!name.test(key) || !reference.test(value) || Object.hasOwn(pairs, key)) {
      return null;
    }
    pairs[key] = value;
  }
  return Object.keys(pairs).length > MAX_ENTRIES ? null : pairs;
}
function parseNewMcpServerForm(form, takenNames) {
  const problems = {};
  let complete = true;
  const name = form.name.trim();
  if (!name) {
    complete = false;
  } else if (!isSafeMcpServerName(name)) {
    problems.name = "invalid";
  } else if (takenNames.has(name)) {
    problems.name = "taken";
  }
  let config = null;
  if (form.type === "stdio") {
    const command = form.command.trim();
    const args = lines(form.args);
    const env2 = parsePairs(form.env, "=", ENV_NAME, ENV_VALUE);
    if (!env2) {
      problems.env = "format";
    }
    if (argsHoldSecret(args)) {
      problems.args = "secret";
    }
    if (!command) {
      complete = false;
    }
    if (env2 && command && !problems.args) {
      config = { type: "stdio", command, args, env: env2 };
    }
  } else {
    const url = form.url.trim();
    const headers = parsePairs(form.headers, ":", HEADER_NAME, HEADER_VALUE);
    if (!headers) {
      problems.headers = "format";
    }
    const problem = url ? urlProblem(url) : null;
    if (!url) {
      complete = false;
    } else if (problem) {
      problems.url = problem;
    }
    if (headers && url && !problem) {
      config = { type: form.type, url, headers };
    }
  }
  const checked = config ? checkNewMcpServerConfig(config) : null;
  if (!complete || Object.keys(problems).length > 0 || !checked) {
    return { ok: false, problems };
  }
  return { ok: true, name, config: checked };
}

// src/shared/agent-profile/editor/agent-profile-mcp-sources.ts
function pluginMcpServerKey(pluginName, server) {
  return `plugin_${pluginName}_${server}`.replace(/[^A-Za-z0-9_-]/g, "_");
}
function unapprovedWorkspaceMcpServers(inventory) {
  const approved = new Set(inventory.approvedWorkspaceMcpServers ?? []);
  return inventory.workspaceMcpServers.filter((name) => !approved.has(name));
}
function mcpServerCandidates(inventory, workspaceCwd) {
  const candidates = [];
  if (workspaceCwd) {
    const unapproved = new Set(unapprovedWorkspaceMcpServers(inventory));
    for (const name of inventory.workspaceMcpServers) {
      if (!unapproved.has(name)) {
        candidates.push({ name, source: { kind: "workspace", cwd: workspaceCwd, name } });
      }
    }
  }
  for (const plugin2 of inventory.plugins) {
    for (const server of plugin2.mcpServers) {
      candidates.push({
        name: pluginMcpServerKey(plugin2.name, server),
        source: { kind: "plugin", cwd: workspaceCwd, pluginId: plugin2.id, server }
      });
    }
  }
  return candidates;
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
function weigh(draft, reading) {
  return weighProfileContext(weighableProfile(draft), reading.inventory, reading.measurements);
}
function withStrict(draft, strict) {
  return {
    ...draft,
    mcpServerNames: strict ? draft.mcpServerNames ?? [...draft.profileMcpServerNames] : null
  };
}
function pluginRows(draft, reading) {
  const { plugins } = reading.inventory;
  const chosen = draft.enabledPlugins ? new Set(draft.enabledPlugins) : null;
  const rows = plugins.map((plugin2) => {
    const status = pluginMeasurementStatus(plugin2.id, reading);
    const withPlugin = weigh(
      togglePluginInDraft(draft, reading.inventory, plugin2.id, true),
      reading
    );
    const without = plugin2.required ? weigh(draft, {
      ...reading,
      inventory: {
        ...reading.inventory,
        plugins: plugins.filter((other) => other.id !== plugin2.id)
      }
    }) : weigh(togglePluginInDraft(draft, reading.inventory, plugin2.id, false), reading);
    const deltaOf = (pick) => pick(withPlugin) - pick(without);
    return {
      id: plugin2.id,
      name: plugin2.name,
      on: profileLoadsPlugin(chosen, plugin2),
      synced: plugin2.scope === "synced",
      required: plugin2.required === true,
      onInClaude: plugin2.enabled,
      notInstalled: false,
      status,
      measuredDelta: status !== "measured" ? null : deltaOf((weight) => weight.measured.tokens),
      estimatedDelta: deltaOf((weight) => weight.estimated.tokens)
    };
  });
  const installed = new Set(plugins.map((plugin2) => plugin2.id));
  for (const id of draft.enabledPlugins ?? []) {
    if (!installed.has(id)) {
      rows.push({
        id,
        name: id,
        on: true,
        synced: false,
        required: false,
        onInClaude: false,
        notInstalled: true,
        status: "none",
        measuredDelta: 0,
        estimatedDelta: 0
      });
    }
  }
  return rows;
}
function strictMcpServerCandidates(draft, reading, workspaceCwd) {
  const picks = Object.entries(draft.mcpServerSources ?? {}).map(([name, source]) => ({
    name,
    source
  }));
  const offered = mcpServerCandidates(reading.inventory, workspaceCwd).map(
    (candidate) => picks.find((pick) => pick.name === candidate.name) ?? candidate
  );
  const taken = new Set(draft.profileMcpServerNames);
  const candidates = [];
  for (const candidate of [
    ...picks.filter((pick) => pick.source.kind === "new"),
    ...offered,
    ...picks
  ]) {
    if (!taken.has(candidate.name)) {
      taken.add(candidate.name);
      candidates.push(candidate);
    }
  }
  return candidates;
}
function mcpRows(draft, reading, workspaceCwd, staleNames) {
  const strict = draft.mcpServerNames !== null;
  const chosen = new Set(draft.mcpServerNames ?? []);
  const stale = new Set(strict ? staleNames : []);
  const recopy = new Set(strict ? draft.mcpServerRecopy ?? [] : []);
  const rows = draft.profileMcpServerNames.map((name) => ({
    name,
    source: "profile",
    on: strict && chosen.has(name),
    switchable: strict,
    ...stale.has(name) ? { stale: true } : {},
    ...recopy.has(name) ? { recopy: true } : {},
    estimatedDelta: strict && chosen.has(name) ? ESTIMATED_TOKENS_PER_MCP_SERVER : 0
  }));
  if (strict) {
    const unapproved = new Set(workspaceCwd ? unapprovedWorkspaceMcpServers(reading.inventory) : []);
    const isUnapproved = (source) => source.kind === "workspace" && source.cwd === workspaceCwd && unapproved.has(source.name);
    const listed = new Set(rows.map((row) => row.name));
    for (const { name, source } of strictMcpServerCandidates(draft, reading, workspaceCwd)) {
      const on2 = chosen.has(name);
      const blocked = isUnapproved(source);
      listed.add(name);
      rows.push({
        name,
        source: source.kind,
        on: on2,
        switchable: !blocked || on2,
        ...blocked ? { unapproved: true } : {},
        estimatedDelta: on2 ? ESTIMATED_TOKENS_PER_MCP_SERVER : 0
      });
    }
    for (const name of unapproved) {
      if (!listed.has(name)) {
        rows.push({
          name,
          source: "workspace",
          on: false,
          switchable: false,
          unapproved: true,
          estimatedDelta: 0
        });
      }
    }
    return rows;
  }
  const defaults = weigh(withStrict(draft, false), reading).estimated.mcpServers;
  for (const server of defaults) {
    rows.push({
      name: server.name,
      source: server.source,
      on: true,
      switchable: false,
      estimatedDelta: server.tokens
    });
  }
  return rows;
}
function profileEditorSwitchRows(draft, reading, workspaceCwd = null, staleMcpNames = []) {
  return {
    plugins: pluginRows(draft, reading),
    mcp: mcpRows(draft, reading, workspaceCwd, staleMcpNames),
    strict: {
      on: draft.mcpServerNames !== null,
      estimatedWithStrict: weigh(withStrict(draft, true), reading).estimated.tokens,
      estimatedWithoutStrict: weigh(withStrict(draft, false), reading).estimated.tokens
    }
  };
}

// src/shared/agent-profile/editor/agent-profile-weight-bar.ts
function profileWeightBar(draft, reading) {
  const weigh2 = (target) => weighProfileContext(weighableProfile(target), reading.inventory, reading.measurements);
  const current = weigh2(draft);
  const everything = weigh2({
    ...draft,
    enabledPlugins: [
      .../* @__PURE__ */ new Set([
        ...draft.enabledPlugins ?? [],
        ...reading.inventory.plugins.map((plugin2) => plugin2.id)
      ])
    ],
    mcpServerNames: null
  });
  const maximum = everything.measured.tokens + everything.estimated.tokens + draft.profileMcpServerNames.length * ESTIMATED_TOKENS_PER_MCP_SERVER;
  const total = current.measured.tokens + current.estimated.tokens;
  return {
    measured: current.measured.tokens,
    estimated: current.estimated.tokens,
    atLeast: current.pending.some((id) => reading.pending.includes(id)),
    percent: maximum <= 0 ? 0 : Math.min(100, Math.max(0, Math.round(total / maximum * 100))),
    failedPlugins: current.pending.filter((id) => reading.failed.includes(id)),
    unmeasuredPluginDirs: current.unmeasuredPluginDirs,
    unknownPlugins: current.unknownPlugins
  };
}

// src/shared/agent-profile/editor/editor-failure.ts
function failureFromPanelRequestError(error) {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : void 0;
  switch (code) {
    case "timeout":
      return { kind: "timeout" };
    case "too_large":
      return { kind: "too_large" };
    case "capability_denied":
    case "consent_required":
    case "not_permitted":
      return { kind: "refused", detail: code };
    case "unavailable":
      return { kind: "failed", detail: "The plugin worker did not start." };
    default:
      return { kind: "failed" };
  }
}
function refusalCause(failure) {
  if (failure.kind !== "refused") {
    return void 0;
  }
  switch (failure.detail) {
    case "method_not_found":
      return "method_missing";
    case "forbidden":
    case "unauthorized":
      return "access_denied";
    default:
      return void 0;
  }
}

// fork-plugins/agent-profile-editor/src/locale.ts
function catalogLocale(tag) {
  return typeof tag === "string" && /^de(?:[-_]|$)/i.test(tag) ? "de" : "en";
}
var plural = (count, one, many) => count === 1 ? one : many;
function localizedCatalog(catalogs, readLocale) {
  return new Proxy(catalogs.en, {
    get: (_target, key) => Reflect.get(catalogs[catalogLocale(readLocale())], key)
  });
}

// fork-plugins/agent-profile-editor/src/messages-de.ts
var MESSAGES_DE = {
  title: "Agent-Profile",
  loading: "Profile werden geladen\u2026",
  retry: "Erneut versuchen",
  noProfiles: "Noch keine Profile",
  noProfilesHint: "Lege eines an, um festzulegen, was Claude beim Start l\xE4dt.",
  profileLabel: "Profil",
  newProfile: "Neu",
  copyProfile: "Kopieren",
  copyToEdit: "Zum Bearbeiten kopieren",
  newProfileName: "Neues Profil",
  groups: { local: "Lokal", default: "Standard", central: "Zentral" },
  badges: { local: "Lokal", default: "Standard", central: "Zentral", account: "Konto" },
  copyOnly: {
    central: "Ein zentrales Profil teilt dein Team, es l\xE4sst sich hier nicht \xE4ndern.",
    default: "Ein Standardprofil bleibt wie ausgeliefert. Kopiere es, um es zu \xE4ndern.",
    account: "Dieses Profil ist mit einem Claude-Konto verkn\xFCpft. Eine Kopie verliert die Verkn\xFCpfung."
  },
  readOnlyTitle: "Schreibgesch\xFCtzt",
  reset: {
    outdatedTitle: "Neuere Vorlage verf\xFCgbar",
    outdated: "Dieses Standardprofil ist eine \xE4ltere Kopie seiner Vorlage. Setze es zur\xFCck, um die aktuelle zu erhalten.",
    editedTitle: "Ge\xE4ndertes Standardprofil",
    edited: (backupId) => `Dieses Standardprofil weicht von seiner Vorlage ab. Beim Zur\xFCcksetzen bleibt deine Fassung als lokales Profil \u201E${backupId}\u201C erhalten.`,
    button: "Auf Vorlage zur\xFCcksetzen",
    resetting: "Wird zur\xFCckgesetzt\u2026",
    done: "Auf die aktuelle Vorlage zur\xFCckgesetzt.",
    doneWithBackup: (backupId) => `Auf die aktuelle Vorlage zur\xFCckgesetzt. Deine Fassung ist als \u201E${backupId}\u201C erhalten.`,
    failureTitle: "Nicht zur\xFCckgesetzt",
    reasons: {
      unknown_default: "Orca hat keine Vorlage f\xFCr dieses Profil.",
      shadowed_by_central: "Ein zentrales Profil mit dieser ID verdeckt das Standardprofil.",
      unavailable: "Dieses Orca kann keine Profile speichern."
    }
  },
  fields: {
    id: "ID",
    idHint: "Buchstaben, Ziffern, Bindestrich und Unterstrich, bis zu 64 Zeichen.",
    idInvalid: "Nur Buchstaben, Ziffern, Bindestrich und Unterstrich verwenden (1 bis 64 Zeichen).",
    idTaken: "Diese ID verwendet bereits ein anderes Profil.",
    name: "Name",
    nameRequired: "Ein Name ist erforderlich.",
    group: "Gruppe",
    description: "Beschreibung",
    permissionsNote: "Hinweis zu Berechtigungen"
  },
  unchangedNote: "Modell, Berechtigungen und System-Prompt bleiben unver\xE4ndert.",
  weight: {
    title: "Kontextgewicht",
    total: "Gesamtgewicht",
    measured: "Gemessen (Plugins)",
    estimated: "Gesch\xE4tzt (MCP, etwa 3.000 je Server)",
    atLeast: "mindestens",
    measuring: (n) => `${n} ${plural(n, "Plugin wird", "Plugins werden")} gemessen`,
    failed: (n) => `${n} ${plural(n, "Messung ist", "Messungen sind")} fehlgeschlagen und nicht mitgez\xE4hlt`,
    unknown: (n) => `${n} ${plural(n, "Plugin ist", "Plugins sind")} nicht installiert und nicht mitgez\xE4hlt`,
    dirs: (n) => `${n} ${plural(n, "Plugin-Ordner l\xE4sst", "Plugin-Ordner lassen")} sich nicht messen und ${plural(n, "ist", "sind")} nicht mitgez\xE4hlt`,
    unavailableTitle: "Gewichte nicht verf\xFCgbar",
    unavailable: {
      runtime_unavailable: "Orca war nicht erreichbar, daher werden keine Gewichte angezeigt.",
      refused: "Orca hat das Lesen der Gewichte abgelehnt.",
      timeout: "Das Lesen der Gewichte hat zu lange gedauert.",
      too_large: "Die Antwort mit den Gewichten war zu gro\xDF.",
      failed: "Die Gewichte konnten nicht gelesen werden."
    },
    accountOnly: {
      ssh: "Dieser Arbeitsbereich l\xE4uft auf einem SSH-Host: Nur die Plugins deines Kontos werden gewogen.",
      runtime: "Dieser Arbeitsbereich l\xE4uft auf einem anderen Host: Nur die Plugins deines Kontos werden gewogen.",
      wsl: "Dieser Arbeitsbereich liegt in WSL: Nur die Plugins deines Kontos werden gewogen.",
      "no-workspace": "Kein Arbeitsbereich ist ge\xF6ffnet: Nur die Plugins deines Kontos werden gewogen."
    },
    mcpJsonNote: "Die .mcp.json des Arbeitsbereichs wird nicht ber\xFCcksichtigt."
  },
  plugins: {
    title: "Plugins",
    mode: { default: "Claude-Standard", custom: "Eigene Auswahl" },
    backToDefault: "Zur\xFCck zum Claude-Standard",
    firstSwitchNote: "Ein geschaltetes Plugin macht aus dem Claude-Standard eine feste Liste: Sp\xE4ter installierte Plugins bleiben f\xFCr dieses Profil aus.",
    organization: "Organisation",
    organizationOff: "Organisation \u2013 in Claudes Einstellungen aus",
    organizationRequired: "Organisation \u2013 Pflicht, l\xE4dt immer",
    notInstalled: "Nicht installiert",
    empty: "Keine Plugins installiert.",
    switchLabel: (name) => `Plugin ${name}`
  },
  delta: {
    measured: (formatted) => `+${formatted} gemessen`,
    estimated: (formatted) => `+~${formatted} MCP gesch\xE4tzt`,
    measuring: "wird gemessen\u2026",
    failed: "Messung fehlgeschlagen",
    none: "\u2013"
  },
  mcp: {
    title: "MCP-Server",
    strictLabel: "Nur Profil-Server laden",
    strictHint: "Aus: Claude l\xE4dt die Server deiner Plugins und des Arbeitsbereichs. An: nur die hier eingeschalteten Server.",
    strictSaves: (formatted) => `Spart ~${formatted} gesch\xE4tzt`,
    strictCosts: (formatted) => `Kostet ~${formatted} gesch\xE4tzt`,
    noProfileServers: "Dieses Profil hat noch keine eigenen MCP-Server. Schalte unten einen Server des Arbeitsbereichs oder eines Plugins ein oder lege einen neuen an.",
    fromPlugin: "aus einem Plugin",
    fromWorkspace: "aus dem Arbeitsbereich",
    fromAccount: "eigener Server (.claude.json), mit striktem Scope aus",
    newServer: "neu, noch nicht gespeichert",
    notLoaded: "nicht geladen",
    unapproved: "in Claude f\xFCr diesen Ordner nicht freigegeben",
    recopy: {
      stale: "Kopie veraltet",
      pending: "Wird beim Speichern neu kopiert",
      copy: "Neu kopieren",
      keep: "Alte Kopie behalten",
      commandChanged: "Befehl in der .mcp.json ge\xE4ndert (Befehl, Argumente oder URL). Neu kopiert l\xE4uft er in jedem Arbeitsbereich, in dem dieses Profil startet: vorher dort pr\xFCfen.",
      fromWorkspace: (workspace) => `Per Name verglichen mit der .mcp.json von ${workspace}; neu kopieren \xFCbernimmt diese Konfiguration`,
      fromPlugin: (plugin2) => `Per Name verglichen mit dem Plugin ${plugin2}; neu kopieren \xFCbernimmt diese Konfiguration`
    },
    readOnlyNote: "Server aus Plugins und dem Arbeitsbereich folgen den Plugin-Schaltern. Schalte \u201ENur Profil-Server laden\u201C ein, um sie einzeln zu w\xE4hlen.",
    copyNote: "Beim Speichern kopiert Orca die Konfiguration eines Arbeitsbereichs- oder Plugin-Servers ins Profil. Sp\xE4tere \xC4nderungen an der .mcp.json oder ein Plugin-Update erreichen die Kopie nicht von selbst: Ein Profil-Server, der vom gleichnamigen Server dieses Arbeitsbereichs oder eines Plugins abweicht, ist als \u201EKopie veraltet\u201C markiert, und \u201ENeu kopieren\u201C \xFCbernimmt beim Speichern dessen aktuelle Konfiguration. Ein kopierter Server aus dem Arbeitsbereich startet danach in jedem Arbeitsbereich, in dem dieses Profil startet. Darum lassen sich nur Server kopieren, die du in Claude f\xFCr diesen Ordner freigegeben hast: in Claudes R\xFCckfrage oder per enabledMcpjsonServers in deinen eigenen Einstellungen. Die .claude/settings.json des Repositorys z\xE4hlt nicht. Eine Freigabe in deinen eigenen oder verwalteten Einstellungen gilt f\xFCr jedes Repository: Kopiere nur aus einem Repository, dem du vertraust.",
    switchLabel: (name) => `MCP-Server ${name}`,
    add: {
      open: "Server hinzuf\xFCgen",
      title: "Neuer MCP-Server",
      name: "Name",
      nameHint: "Buchstaben, Ziffern, Bindestrich und Unterstrich, bis zu 64 Zeichen.",
      type: "Typ",
      types: { stdio: "Befehl (stdio)", http: "HTTP", sse: "SSE" },
      command: "Befehl",
      args: "Argumente, eines pro Zeile",
      env: "Umgebung, ein NAME=${VARIABLE} pro Zeile",
      url: "URL",
      headers: "Header, ein Name: ${VARIABLE} pro Zeile",
      secretsHint: "Kein Geheimnis geh\xF6rt hier als Text hinein: Werte f\xFCr Umgebung und Header sowie ein Token in den Argumenten (--api-key) oder der URL (?api_key=) sind ${VARIABLE}-Verweise, die Claude beim Start aus der Umgebung f\xFCllt.",
      problems: {
        nameInvalid: "Nur Buchstaben, Ziffern, Bindestrich und Unterstrich (1 bis 64 Zeichen).",
        nameTaken: "Ein Server mit diesem Namen steht schon in der Liste.",
        urlInvalid: "Gib eine http- oder https-URL ein.",
        urlCredentials: "Kein Benutzername, Passwort oder Token in der URL: Ein Token-Parameter (etwa api_key) braucht einen ${VARIABLE}-Verweis, oder leg den Token als ${VARIABLE} in einen Header.",
        args: "Ein Token nach --token, --api-key oder einer \xE4hnlichen Option muss ein ${VARIABLE}-Verweis sein, damit kein Geheimnis gespeichert wird.",
        env: "Jede Zeile NAME=${VARIABLE}. Ein ausgeschriebener Wert wird abgelehnt, damit kein Geheimnis gespeichert wird.",
        headers: "Jede Zeile Name: ${VARIABLE} oder Name: Bearer ${VARIABLE}. Ein ausgeschriebener Wert wird abgelehnt."
      },
      submit: "Hinzuf\xFCgen",
      cancel: "Abbrechen"
    }
  },
  tip: {
    badge: (runs) => `Keine Nutzung in ${runs} L\xE4ufen erkannt`,
    text: (runs) => `Kein Skill-, Agent- oder MCP-Aufruf in den letzten ${runs} L\xE4ufen erkannt`
  },
  save: {
    save: "Speichern",
    create: "Profil anlegen",
    saving: "Wird gespeichert\u2026",
    discard: "\xC4nderungen verwerfen",
    saved: "Gespeichert. Im Start-Picker ausw\xE4hlbar.",
    confirmDiscardTitle: "Ungespeicherte \xC4nderungen verwerfen?",
    confirmDiscard: "Verwerfen",
    keepEditing: "Weiter bearbeiten",
    restored: "Ungespeicherter Entwurf wiederhergestellt.",
    changedTitle: "Inzwischen ge\xE4ndert",
    changed: "Dieses Profil wurde ge\xE4ndert, nachdem du mit dem Bearbeiten begonnen hast.",
    reload: "Neu laden",
    saveAsCopy: "Als Kopie speichern",
    gone: "Das bearbeitete Profil gibt es nicht mehr. Der Entwurf wurde verworfen.",
    failureTitle: "Nicht gespeichert",
    reasons: {
      invalid_profile: "Das Profil ist ung\xFCltig. Name und ID pr\xFCfen.",
      account_profile: "Ein mit einem Claude-Konto verkn\xFCpftes Profil l\xE4sst sich hier nicht \xE4ndern. Kopiere es stattdessen.",
      default_read_only: "Ein Standardprofil l\xE4sst sich nicht \xE4ndern. Kopiere es stattdessen.",
      reserved_default_id: "Diese ID geh\xF6rt zu einem Standardprofil.",
      central_id: "Ein zentrales Profil verwendet diese ID bereits.",
      id_taken: "Diese ID verwendet bereits ein anderes Profil.",
      not_found: "Das Profil gibt es nicht mehr.",
      conflict: "Das Profil wurde ge\xE4ndert, nachdem du mit dem Bearbeiten begonnen hast.",
      unknown_mcp_server: "Ein MCP-Server lie\xDF sich dort, wo er gew\xE4hlt wurde, nicht lesen: im Profil, in der .mcp.json des Arbeitsbereichs oder im Plugin.",
      unapproved_mcp_server: "Ein MCP-Server aus dem Arbeitsbereich ist in Claude f\xFCr seinen Ordner nicht freigegeben oder dort abgelehnt. Gib ihn in Claude frei und speichere erneut.",
      invalid_mcp_server: "Ein neuer MCP-Server ist ung\xFCltig: Werte f\xFCr Umgebung und Header m\xFCssen ${VARIABLE}-Verweise sein.",
      unavailable: "Dieses Orca kann keine Profile speichern."
    },
    requestFailed: {
      runtime_unavailable: "Orca war nicht erreichbar.",
      refused: "Orca hat die Anfrage abgelehnt.",
      timeout: "Orca hat zu lange f\xFCr die Antwort gebraucht.",
      too_large: "Die Anfrage war zu gro\xDF.",
      failed: "Die Anfrage ist fehlgeschlagen."
    }
  },
  loadFailed: {
    runtime_unavailable: "Orca war nicht erreichbar. L\xE4uft die App?",
    refused: "Orca hat das Auflisten der Profile abgelehnt.",
    timeout: "Orca hat zu lange f\xFCr die Antwort gebraucht.",
    too_large: "Die Profilliste war zu gro\xDF.",
    failed: "Die Profile konnten nicht geladen werden."
  },
  loadRefused: {
    method_missing: "Dieses Orca kann keine Profile bearbeiten. Daf\xFCr ist der INNONAV-Fork von Orca n\xF6tig (die Profilmethoden kommen von ihm).",
    access_denied: "Orca hat den Zugriff des Plugins nicht angenommen. Starte Orca neu und versuche es erneut; bleibt es dabei, erreicht das Plugin wahrscheinlich eine andere Orca-Instanz."
  },
  tipsBasis: "Tipps stammen aus deinen letzten L\xE4ufen. Erkannt werden Skills, Subagenten und MCP-Aufrufe, Slash-Befehle und Hooks nicht.",
  usageUnavailable: "Nutzungstipps sind nicht verf\xFCgbar: Die Nutzungserfassung ist aus oder hat noch keine L\xE4ufe."
};

// fork-plugins/agent-profile-editor/src/messages-en.ts
var MESSAGES_EN = {
  title: "Agent profiles",
  loading: "Loading profiles\u2026",
  retry: "Try again",
  noProfiles: "No profiles yet",
  noProfilesHint: "Create one to choose what Claude loads at the start.",
  profileLabel: "Profile",
  newProfile: "New",
  copyProfile: "Copy",
  copyToEdit: "Copy to edit",
  newProfileName: "New profile",
  groups: { local: "Local", default: "Default", central: "Central" },
  badges: { local: "Local", default: "Default", central: "Central", account: "Account" },
  copyOnly: {
    central: "A central profile is shared by your team and cannot be changed here.",
    default: "A default profile stays as shipped. Copy it to change it.",
    account: "This profile is linked to a Claude account. Copying it drops the account link."
  },
  readOnlyTitle: "Read-only",
  reset: {
    outdatedTitle: "Newer template available",
    outdated: "This default profile is an older copy of its template. Reset it to get the current one.",
    editedTitle: "Changed default profile",
    edited: (backupId) => `This default profile differs from its template. A reset keeps your version as the local profile "${backupId}".`,
    button: "Reset to template",
    resetting: "Resetting\u2026",
    done: "Reset to the current template.",
    doneWithBackup: (backupId) => `Reset to the current template. Your version is kept as "${backupId}".`,
    failureTitle: "Not reset",
    reasons: {
      unknown_default: "Orca has no template for this profile.",
      shadowed_by_central: "A central profile with this ID hides the default profile.",
      unavailable: "This Orca cannot store profiles."
    }
  },
  fields: {
    id: "ID",
    idHint: "Letters, digits, dash and underscore, up to 64 characters.",
    idInvalid: "Use letters, digits, dash and underscore only (1 to 64 characters).",
    idTaken: "This ID is already used by another profile.",
    name: "Name",
    nameRequired: "A name is required.",
    group: "Group",
    description: "Description",
    permissionsNote: "Permissions note"
  },
  unchangedNote: "Model, permissions and system prompt stay unchanged.",
  weight: {
    title: "Context weight",
    total: "Total weight",
    measured: "Measured (plugins)",
    estimated: "Estimated (MCP, about 3,000 per server)",
    atLeast: "at least",
    measuring: (n) => `${n} ${plural(n, "plugin is", "plugins are")} being measured`,
    failed: (n) => `${n} ${plural(n, "measurement", "measurements")} failed and not counted`,
    unknown: (n) => `${n} ${plural(n, "plugin is", "plugins are")} not installed and not counted`,
    dirs: (n) => `${n} plugin ${plural(n, "folder", "folders")} cannot be measured and not counted`,
    unavailableTitle: "Weights unavailable",
    unavailable: {
      runtime_unavailable: "Orca could not be reached, so no weights are shown.",
      refused: "Orca refused to read the weights.",
      timeout: "Reading the weights took too long.",
      too_large: "The weights answer was too large.",
      failed: "The weights could not be read."
    },
    accountOnly: {
      ssh: "This workspace runs on an SSH host: only your account\u2019s plugins are weighed.",
      runtime: "This workspace runs on another host: only your account\u2019s plugins are weighed.",
      wsl: "This workspace is in WSL: only your account\u2019s plugins are weighed.",
      "no-workspace": "No workspace is open: only your account\u2019s plugins are weighed."
    },
    mcpJsonNote: "The workspace .mcp.json is not considered."
  },
  plugins: {
    title: "Plugins",
    mode: { default: "Claude default", custom: "Custom selection" },
    backToDefault: "Back to Claude default",
    firstSwitchNote: "Switching one plugin turns the Claude default into a fixed list: plugins you install later stay off for this profile.",
    organization: "Organization",
    organizationOff: "Organization \u2013 off in Claude\u2019s settings",
    organizationRequired: "Organization \u2013 required, always loads",
    notInstalled: "Not installed",
    empty: "No plugins are installed.",
    switchLabel: (name) => `Plugin ${name}`
  },
  delta: {
    measured: (formatted) => `+${formatted} measured`,
    estimated: (formatted) => `+~${formatted} MCP estimated`,
    measuring: "measuring\u2026",
    failed: "measurement failed",
    none: "\u2013"
  },
  mcp: {
    title: "MCP servers",
    strictLabel: "Load only profile servers",
    strictHint: "Off: Claude loads the servers of your plugins and the workspace. On: only the servers switched on here.",
    strictSaves: (formatted) => `Saves ~${formatted} estimated`,
    strictCosts: (formatted) => `Adds ~${formatted} estimated`,
    noProfileServers: "This profile has no MCP servers of its own yet. Switch on a server of the workspace or a plugin below, or add a new one.",
    fromPlugin: "from a plugin",
    fromWorkspace: "from the workspace",
    fromAccount: "your own server (.claude.json), off with a strict scope",
    newServer: "new, not saved yet",
    notLoaded: "not loaded",
    unapproved: "not approved in Claude for this folder",
    recopy: {
      stale: "Copy out of date",
      pending: "Copied again on save",
      copy: "Copy again",
      keep: "Keep old copy",
      commandChanged: "Command changed in the .mcp.json (command, arguments or URL). Copied again, it runs in every workspace this profile starts in: check it there first.",
      // Matched by name only: the source need not be where the copy came from (#120).
      fromWorkspace: (workspace) => `Compared by name with the .mcp.json of ${workspace}; copying again takes that config`,
      fromPlugin: (plugin2) => `Compared by name with plugin ${plugin2}; copying again takes that config`
    },
    readOnlyNote: "Servers of plugins and the workspace follow the plugin switches. Turn on \u201CLoad only profile servers\u201D to pick them one by one.",
    copyNote: "Saving copies the config of a workspace or plugin server into the profile. Later changes to the .mcp.json or a plugin update do not reach the copy by themselves: a profile server that differs from the server of the same name in this workspace or a plugin is marked \u201CCopy out of date\u201D, and \u201CCopy again\u201D takes that server\u2019s current config on save. A copied workspace server then starts in every workspace this profile starts in, so only servers you approved in Claude for this folder can be copied: in Claude\u2019s prompt, or in enabledMcpjsonServers of your own settings. The repository\u2019s own .claude/settings.json does not count. An approval in your own or managed settings covers every repository: copy only from a repository you trust.",
    switchLabel: (name) => `MCP server ${name}`,
    add: {
      open: "Add server",
      title: "New MCP server",
      name: "Name",
      nameHint: "Letters, digits, dash and underscore, up to 64 characters.",
      type: "Type",
      types: { stdio: "Command (stdio)", http: "HTTP", sse: "SSE" },
      command: "Command",
      args: "Arguments, one per line",
      env: "Environment, one NAME=${VARIABLE} per line",
      url: "URL",
      headers: "Headers, one Name: ${VARIABLE} per line",
      secretsHint: "No secret goes in here as text: environment and header values, and a token in the arguments (--api-key) or the URL (?api_key=), are ${VARIABLE} references that Claude fills in from the environment at the start.",
      problems: {
        nameInvalid: "Use letters, digits, dash and underscore only (1 to 64 characters).",
        nameTaken: "A server with this name is already listed.",
        urlInvalid: "Enter an http or https URL.",
        urlCredentials: "No user name, password or token in the URL: a token parameter (such as api_key) takes a ${VARIABLE} reference, or put the token in a header as ${VARIABLE}.",
        args: "A token after --token, --api-key or a similar flag must be a ${VARIABLE} reference, so no secret is stored.",
        env: "Each line NAME=${VARIABLE}. A value written out is refused, so no secret is stored.",
        headers: "Each line Name: ${VARIABLE} or Name: Bearer ${VARIABLE}. A value written out is refused."
      },
      submit: "Add",
      cancel: "Cancel"
    }
  },
  tip: {
    badge: (runs) => `No use detected in ${runs} runs`,
    text: (runs) => `No skill, agent or MCP call detected in the last ${runs} runs`
  },
  save: {
    save: "Save",
    create: "Create profile",
    saving: "Saving\u2026",
    discard: "Discard changes",
    saved: "Saved. Selectable in the start picker.",
    confirmDiscardTitle: "Discard unsaved changes?",
    confirmDiscard: "Discard",
    keepEditing: "Keep editing",
    restored: "Unsaved draft restored.",
    changedTitle: "Changed meanwhile",
    changed: "This profile was changed after you started editing.",
    reload: "Reload",
    saveAsCopy: "Save as copy",
    gone: "The profile you were editing no longer exists. The draft was discarded.",
    failureTitle: "Not saved",
    reasons: {
      invalid_profile: "The profile is not valid. Check the name and ID.",
      account_profile: "A profile linked to a Claude account cannot be changed here. Copy it instead.",
      default_read_only: "A default profile cannot be changed. Copy it instead.",
      reserved_default_id: "This ID belongs to a default profile.",
      central_id: "A central profile already uses this ID.",
      id_taken: "This ID is already used by another profile.",
      not_found: "The profile does not exist any more.",
      conflict: "The profile was changed after you started editing.",
      unknown_mcp_server: "An MCP server could not be read where it was picked: the profile, the workspace .mcp.json or the plugin.",
      unapproved_mcp_server: "A workspace MCP server is not approved in Claude for its folder, or rejected there. Approve it in Claude, then save again.",
      invalid_mcp_server: "A new MCP server is not valid: environment and header values must be ${VARIABLE} references.",
      unavailable: "This Orca cannot store profiles."
    },
    requestFailed: {
      runtime_unavailable: "Orca could not be reached.",
      refused: "Orca refused the request.",
      timeout: "Orca took too long to answer.",
      too_large: "The request was too large.",
      failed: "The request failed."
    }
  },
  loadFailed: {
    runtime_unavailable: "Orca could not be reached. Is the app running?",
    refused: "Orca refused to list the profiles.",
    timeout: "Orca took too long to answer.",
    too_large: "The profile list was too large.",
    failed: "The profiles could not be loaded."
  },
  loadRefused: {
    method_missing: "This Orca cannot edit profiles. The editor needs the INNONAV fork of Orca (the profile methods are fork code).",
    access_denied: "Orca did not accept the access of this plugin. Restart Orca, then try again; if it persists, the plugin may be reaching a different Orca instance."
  },
  tipsBasis: "Tips come from your recent runs. Skills, subagents and MCP calls are detected; slash commands and hooks are not.",
  usageUnavailable: "Usage tips are not available: usage tracking is off or has no runs yet."
};

// fork-plugins/agent-profile-editor/src/messages.ts
var formatTokens = (tokens, locale) => new Intl.NumberFormat(locale).format(Math.round(tokens));
function uiLocale() {
  try {
    return env.locale;
  } catch {
    return void 0;
  }
}
var M = localizedCatalog({ en: MESSAGES_EN, de: MESSAGES_DE }, uiLocale);

// src/shared/agent-profile/editor/latest-gate.ts
function createLatestGate() {
  let latest = 0;
  let settled = true;
  return {
    begin() {
      latest += 1;
      settled = false;
      const number = latest;
      const ticket = (() => number === latest);
      ticket.settle = () => {
        if (number === latest) {
          settled = true;
        }
      };
      return ticket;
    },
    busy: () => !settled
  };
}

// fork-plugins/agent-profile-editor/src/panel-state.ts
var loadState = atom("load", { status: "loading" });
var storedDraft = atom("draft", null, {
  persist: "plugin",
  version: 1
});
var draftNotice = atom("draftNotice", null);
var saveState = atom("save", { status: "idle" });
var usageState = atom("usage", null);
var pendingSwitch = atom("pendingSwitch", null);
var mcpServerForm = atom("mcpServerForm", null);
var entryOf = (entries, id) => entries.find((entry) => entry.profile.id === id) ?? null;
var isDraftDirty = (stored) => stored !== null && isAgentProfileDraftDirty(stored.initial, stored.draft);
function weightReadingOf(state) {
  if (state.status === "ready" && state.weights.status === "ready") {
    return { reading: state.weights.reading, known: true };
  }
  return {
    reading: {
      inventory: { plugins: [], workspaceMcpServers: [] },
      measurements: {},
      pending: [],
      failed: []
    },
    known: false
  };
}
function workspaceCwdOf(state) {
  if (state.status !== "ready") {
    return null;
  }
  const { params } = state.weights.target;
  return "cwd" in params ? params.cwd : null;
}
function staleMcpCopiesOf(state, baseId) {
  if (state.status !== "ready" || baseId === null || state.mcpCopies?.status !== "ready") {
    return {};
  }
  return state.mcpCopies.stale[baseId] ?? {};
}
function staleMcpCopyKeysOf(state, baseId) {
  if (state.status !== "ready" || baseId === null || state.mcpCopies?.status !== "ready") {
    return {};
  }
  return state.mcpCopies.changedKeys?.[baseId] ?? {};
}
function withoutStaleMcpCopies(state, profileId, names) {
  if (state.status !== "ready" || state.mcpCopies?.status !== "ready" || names.length === 0) {
    return state;
  }
  const servers = state.mcpCopies.stale[profileId];
  if (!servers) {
    return state;
  }
  const dropped = new Set(names);
  const left = Object.fromEntries(Object.entries(servers).filter(([name]) => !dropped.has(name)));
  const { [profileId]: _old, ...others } = state.mcpCopies.stale;
  return {
    ...state,
    mcpCopies: {
      ...state.mcpCopies,
      stale: Object.keys(left).length > 0 ? { ...others, [profileId]: left } : others
    }
  };
}
function loadedState() {
  const state = read(loadState);
  return state.status === "ready" ? state : null;
}
var takenIds = () => new Set(loadedState()?.catalog.takenIds ?? []);

// fork-plugins/agent-profile-editor/src/panel-actions.ts
var snapshotGate = createLatestGate();
var weightsGate = createLatestGate();
var firstSnapshot = true;
var SNAPSHOT_TIMEOUT_MS = 45e3;
function seedEdit(entry) {
  const draft = draftFromProfile(entry.profile);
  return {
    draft,
    initial: draft,
    mode: "update",
    baseId: entry.profile.id,
    baseDigest: entry.digest,
    stash: null,
    idTouched: true,
    pluginListNoted: draft.enabledPlugins !== null
  };
}
function seedCopy(entry) {
  const draft = draftFromProfile(copyAgentProfileForEditing(entry.profile, takenIds()));
  return {
    draft,
    initial: draft,
    mode: "create",
    baseId: entry.profile.id,
    baseDigest: entry.digest,
    stash: null,
    idTouched: false,
    pluginListNoted: draft.enabledPlugins !== null
  };
}
function seedNew() {
  const draft = newAgentProfileDraft(M.newProfileName, takenIds());
  return {
    draft,
    initial: draft,
    mode: "create",
    baseId: null,
    baseDigest: null,
    stash: null,
    idTouched: false,
    pluginListNoted: false
  };
}
function adopt(stored) {
  set(storedDraft, stored);
  set(draftNotice, null);
  set(pendingSwitch, null);
  set(mcpServerForm, null);
  set(saveState, { status: "idle" });
}
function reconcileDraft(entries) {
  const stored = read(storedDraft);
  const wasFirst = firstSnapshot;
  firstSnapshot = false;
  const first = entries[0] ?? null;
  if (!stored) {
    adopt(first ? seedEdit(first) : null);
    return;
  }
  if (stored.baseId === null) {
    return;
  }
  const state = draftBaseState({ baseId: stored.baseId, baseDigest: stored.baseDigest }, entries);
  const dirty = isDraftDirty(stored);
  if (state === "gone") {
    adopt(first ? seedEdit(first) : null);
    set(draftNotice, "gone");
  } else if (stored.mode === "update" && !dirty) {
    const entry = entryOf(entries, stored.baseId);
    if (entry && entry.digest !== stored.baseDigest) {
      set(storedDraft, seedEdit(entry));
    }
  } else if (state === "changed") {
    set(draftNotice, "changed");
  } else if (wasFirst && dirty) {
    set(draftNotice, "restored");
  }
}
async function refreshSnapshot() {
  const isLatest = snapshotGate.begin();
  weightsGate.begin().settle();
  let answer;
  try {
    answer = await plugin.request("editor.snapshot", {}, { timeoutMs: SNAPSHOT_TIMEOUT_MS });
  } catch (error) {
    answer = { ok: false, error: failureFromPanelRequestError(error) };
  }
  if (!isLatest()) {
    return;
  }
  if (!answer.ok) {
    if (read(loadState).status !== "ready") {
      set(loadState, { status: "failed", error: answer.error });
    }
    return;
  }
  set(loadState, { status: "ready", ...answer.snapshot });
  reconcileDraft(answer.snapshot.catalog.entries);
}
async function refreshWeights() {
  if (weightsGate.busy()) {
    return;
  }
  const isLatest = weightsGate.begin();
  try {
    const weights = await plugin.request("editor.weights", {}, { timeoutMs: SNAPSHOT_TIMEOUT_MS });
    const state = loadedState();
    if (isLatest() && state) {
      set(loadState, { ...state, weights });
    }
  } catch {
  } finally {
    isLatest.settle();
  }
}
function weightsArePending() {
  const state = loadedState();
  return state?.weights.status === "ready" && state.weights.reading.pending.length > 0;
}
async function applyEditorTarget() {
  let taken;
  try {
    taken = await plugin.request("editor.takeTarget", {}, { timeoutMs: 1e4 });
  } catch {
    return;
  }
  const { profileId } = taken;
  if (profileId === null) {
    return;
  }
  const known = () => entryOf(loadedState()?.catalog.entries ?? [], profileId) !== null;
  if (!known()) {
    await refreshSnapshot();
  }
  if (known()) {
    requestSwitch({ kind: "select", id: profileId });
  }
}
async function ensureUsage() {
  if (read(usageState) !== null) {
    return;
  }
  set(usageState, "loading");
  try {
    set(usageState, await plugin.request("editor.usage", {}, { timeoutMs: 9e4 }));
  } catch {
    set(usageState, { status: "unavailable" });
  }
}
function applySwitch(target) {
  const state = loadedState();
  if (!state) {
    return;
  }
  const { entries } = state.catalog;
  if (target.kind === "new") {
    adopt(seedNew());
    return;
  }
  if (target.kind === "select") {
    const entry2 = entryOf(entries, target.id);
    if (entry2) {
      adopt(seedEdit(entry2));
    }
    return;
  }
  const entry = entryOf(entries, read(storedDraft)?.baseId ?? null);
  if (entry) {
    adopt(seedCopy(entry));
  }
}
function requestSwitch(target) {
  if (isDraftDirty(read(storedDraft))) {
    set(pendingSwitch, target);
    return;
  }
  applySwitch(target);
}
function confirmPendingSwitch() {
  const target = read(pendingSwitch);
  if (target) {
    applySwitch(target);
  }
}
function cancelPendingSwitch() {
  set(pendingSwitch, null);
}
function discardChanges() {
  const stored = read(storedDraft);
  if (!stored) {
    return;
  }
  adopt({ ...stored, draft: stored.initial, stash: null });
}
function reloadBase() {
  const stored = read(storedDraft);
  const entry = entryOf(loadedState()?.catalog.entries ?? [], stored?.baseId ?? null);
  if (stored && entry) {
    adopt(stored.mode === "update" ? seedEdit(entry) : seedCopy(entry));
  }
}
function saveAsCopy() {
  const stored = read(storedDraft);
  if (!stored) {
    return;
  }
  const draft = {
    ...stored.draft,
    id: freshAgentProfileId(stored.draft.id, takenIds(), "copy"),
    name: `${stored.draft.name} (copy)`
  };
  adopt({ ...stored, draft, initial: stored.initial, mode: "create", idTouched: false });
}
async function saveDraft() {
  const stored = read(storedDraft);
  if (!stored || read(saveState).status === "saving") {
    return;
  }
  set(saveState, { status: "saving" });
  const request = {
    mode: stored.mode,
    id: stored.draft.id,
    ...stored.mode === "create" && stored.baseId ? { baseId: stored.baseId } : {},
    ...stored.mode === "update" && stored.baseDigest ? { baseDigest: stored.baseDigest } : {},
    fields: editorFieldsOf(stored.draft)
  };
  let answer;
  try {
    answer = await plugin.request("editor.save", request, { timeoutMs: 3e4 });
  } catch (error) {
    set(saveState, { status: "failed", error: failureFromPanelRequestError(error) });
    return;
  }
  if (!answer.ok) {
    set(saveState, { status: "failed", error: answer.error });
    return;
  }
  if (!answer.result.ok) {
    set(saveState, { status: "refused", reason: answer.result.reason });
    if (answer.result.reason === "conflict") {
      set(draftNotice, "changed");
    }
    return;
  }
  adopt(seedEdit(answer.result));
  set(
    loadState,
    withoutStaleMcpCopies(
      read(loadState),
      answer.result.profile.id,
      request.fields.mcpServerRecopy ?? []
    )
  );
  firstSnapshot = false;
  set(saveState, { status: "saved" });
  await refreshSnapshot();
}

// src/shared/agent-profile/editor/agent-profile-mcp-recopy.ts
var COMMAND_KEYS = ["command", "args", "url"];
function recopyChangesCommand(source, changedKeys) {
  return source?.kind === "workspace" && (changedKeys ?? []).some((key) => COMMAND_KEYS.includes(key));
}
function setMcpServerRecopy(draft, name, source) {
  if (draft.mcpServerNames === null || !draft.profileMcpServerNames.includes(name)) {
    return draft;
  }
  const { [name]: _dropped, ...sources } = draft.mcpServerSources ?? {};
  const recopy = (draft.mcpServerRecopy ?? []).filter((entry) => entry !== name);
  const { mcpServerSources: _sources, mcpServerRecopy: _recopy, ...rest } = draft;
  const nextSources = source ? { ...sources, [name]: source } : sources;
  const nextRecopy = source ? [...recopy, name] : recopy;
  return {
    ...rest,
    ...Object.keys(nextSources).length > 0 ? { mcpServerSources: nextSources } : {},
    ...nextRecopy.length > 0 ? { mcpServerRecopy: nextRecopy } : {}
  };
}

// fork-plugins/agent-profile-editor/src/panel-draft-edits.ts
function editDraft(change) {
  update(storedDraft, (stored) => stored ? change(stored) : stored);
  if (read(saveState).status !== "saving") {
    set(saveState, { status: "idle" });
  }
}
var patch = (stored, next) => ({
  ...stored,
  draft: { ...stored.draft, ...next }
});
function setName(name) {
  const taken = takenIds();
  editDraft(
    (stored) => patch(stored, {
      name,
      ...stored.mode === "create" && !stored.idTouched ? { id: freshAgentProfileId(name, taken) } : {}
    })
  );
}
function setId(id) {
  editDraft((stored) => ({ ...patch(stored, { id }), idTouched: true }));
}
function setText(field, value) {
  editDraft((stored) => patch(stored, { [field]: value }));
}
function togglePlugin(id, on2) {
  const inventory = weightReadingOf(read(loadState)).reading.inventory;
  editDraft((stored) => ({
    ...stored,
    draft: togglePluginInDraft(stored.draft, inventory, id, on2),
    pluginListNoted: true
  }));
}
function backToClaudeDefault() {
  editDraft((stored) => ({ ...stored, draft: resetPluginsToClaudeDefault(stored.draft) }));
}
function setStrictMcp(on2) {
  editDraft((stored) => {
    const next = setStrictMcpScope(stored.draft, stored.stash, on2);
    return { ...stored, draft: next.draft, stash: next.stash };
  });
}
function toggleMcp(name, on2) {
  const state = read(loadState);
  const { reading } = weightReadingOf(state);
  editDraft((stored) => {
    const candidate = strictMcpServerCandidates(stored.draft, reading, workspaceCwdOf(state)).find(
      (entry) => entry.name === name
    );
    return { ...stored, draft: toggleMcpServerInDraft(stored.draft, name, on2, candidate?.source) };
  });
}
function recopyMcp(name, on2) {
  const state = read(loadState);
  editDraft((stored) => {
    const source = on2 ? staleMcpCopiesOf(state, stored.baseId)[name] ?? null : null;
    if (on2 && !source) {
      return stored;
    }
    return { ...stored, draft: setMcpServerRecopy(stored.draft, name, source) };
  });
}
function openMcpServerForm() {
  set(mcpServerForm, { ...EMPTY_NEW_MCP_SERVER_FORM });
}
function closeMcpServerForm() {
  set(mcpServerForm, null);
}
function editMcpServerForm(change) {
  update(mcpServerForm, (form) => form ? { ...form, ...change } : form);
}
function submitMcpServerForm(takenNames) {
  const form = read(mcpServerForm);
  const parsed = form ? parseNewMcpServerForm(form, takenNames) : null;
  if (!parsed?.ok) {
    return;
  }
  editDraft((stored) => ({
    ...stored,
    draft: addNewMcpServerToDraft(stored.draft, parsed.name, parsed.config)
  }));
  set(mcpServerForm, null);
}

// fork-plugins/agent-profile-editor/src/jsx-runtime.ts
import { Fragment, jsx, jsxs } from "orca/jsx-runtime";

// fork-plugins/agent-profile-editor/src/panel-reset.tsx
var resetState = atom("reset", { status: "idle" });
function canResetDefault(entry) {
  return entry?.origin === "default" && (entry.defaultState === "outdated" || entry.defaultState === "edited");
}
async function resetDefault(id) {
  if (read(resetState).status === "resetting") {
    return;
  }
  set(resetState, { status: "resetting", id });
  let answer;
  try {
    answer = await plugin.request("editor.resetDefault", { id }, { timeoutMs: 3e4 });
  } catch (error) {
    set(resetState, { status: "failed", id, error: failureFromPanelRequestError(error) });
    return;
  }
  if (!answer.ok) {
    set(resetState, { status: "failed", id, error: answer.error });
    return;
  }
  if (!answer.result.ok) {
    set(resetState, { status: "refused", id, reason: answer.result.reason });
    return;
  }
  set(resetState, {
    status: "done",
    id,
    ...answer.result.backupId ? { backupId: answer.result.backupId } : {}
  });
  await refreshSnapshot();
}
function ResetDefault(props) {
  const { entry } = props;
  const state = read(resetState);
  const id = entry?.profile.id ?? null;
  const result = state.status !== "idle" && state.id === id ? state : null;
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    entry && canResetDefault(entry) ? /* @__PURE__ */ jsx(
      Callout,
      {
        tone: "warning",
        title: entry.defaultState === "edited" ? M.reset.editedTitle : M.reset.outdatedTitle,
        children: /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
          /* @__PURE__ */ jsx(Text, { size: "sm", children: entry.defaultState === "edited" ? M.reset.edited(freshAgentProfileId(entry.profile.id, takenIds(), "edited")) : M.reset.outdated }),
          /* @__PURE__ */ jsx(Row, { children: /* @__PURE__ */ jsx(
            Button,
            {
              size: "sm",
              disabled: result?.status === "resetting",
              onPress: () => void resetDefault(entry.profile.id),
              children: result?.status === "resetting" ? M.reset.resetting : M.reset.button
            }
          ) })
        ] })
      }
    ) : null,
    result?.status === "done" ? /* @__PURE__ */ jsx(Callout, { tone: "success", children: result.backupId ? M.reset.doneWithBackup(result.backupId) : M.reset.done }) : null,
    result?.status === "refused" ? /* @__PURE__ */ jsx(Callout, { tone: "danger", title: M.reset.failureTitle, children: M.reset.reasons[result.reason] }) : null,
    result?.status === "failed" ? /* @__PURE__ */ jsx(Callout, { tone: "danger", title: M.reset.failureTitle, children: M.save.requestFailed[result.error.kind] }) : null
  ] });
}

// fork-plugins/agent-profile-editor/src/panel-profile-header.tsx
var UNSAVED = "__draft__";
var optionLabel = (entry) => `${entry.profile.name} (${entry.profile.accountId !== void 0 ? M.badges.account : M.badges[entry.origin]})`;
function ProfileHeader(props) {
  const { entries, stored, editability } = props;
  const creating = stored.mode === "create";
  const options = entries.map((entry) => ({ value: entry.profile.id, label: optionLabel(entry) }));
  if (creating) {
    options.unshift({ value: UNSAVED, label: `${stored.draft.name || M.newProfileName} (unsaved)` });
  }
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    /* @__PURE__ */ jsx(
      Select,
      {
        label: M.profileLabel,
        value: creating ? UNSAVED : stored.baseId ?? "",
        options,
        onChange: (id) => id === UNSAVED ? void 0 : requestSwitch({ kind: "select", id })
      }
    ),
    /* @__PURE__ */ jsxs(Row, { gap: "xs", children: [
      /* @__PURE__ */ jsx(
        Button,
        {
          size: "sm",
          variant: "outline",
          icon: "add",
          onPress: () => requestSwitch({ kind: "new" }),
          children: M.newProfile
        }
      ),
      /* @__PURE__ */ jsx(
        Button,
        {
          size: "sm",
          variant: "outline",
          icon: "copy",
          disabled: stored.baseId === null,
          onPress: () => requestSwitch({ kind: "copy" }),
          children: M.copyProfile
        }
      )
    ] }),
    editability.kind === "copy-only" ? /* @__PURE__ */ jsx(Callout, { tone: "neutral", title: M.readOnlyTitle, children: /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
      /* @__PURE__ */ jsx(Text, { size: "sm", children: M.copyOnly[editability.reason] }),
      /* @__PURE__ */ jsx(Row, { children: /* @__PURE__ */ jsx(Button, { size: "sm", onPress: () => requestSwitch({ kind: "copy" }), children: M.copyToEdit }) })
    ] }) }) : null,
    creating ? null : /* @__PURE__ */ jsx(ResetDefault, { entry: entryOf(entries, stored.baseId) })
  ] });
}
function DraftNotices() {
  const notice = read(draftNotice);
  const pending = read(pendingSwitch);
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    pending ? /* @__PURE__ */ jsx(Callout, { tone: "warning", title: M.save.confirmDiscardTitle, children: /* @__PURE__ */ jsxs(Row, { gap: "xs", children: [
      /* @__PURE__ */ jsx(Button, { size: "sm", tone: "danger", onPress: confirmPendingSwitch, children: M.save.confirmDiscard }),
      /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onPress: cancelPendingSwitch, children: M.save.keepEditing })
    ] }) }) : null,
    notice === "restored" ? /* @__PURE__ */ jsx(Callout, { tone: "neutral", children: M.save.restored }) : null,
    notice === "gone" ? /* @__PURE__ */ jsx(Callout, { tone: "warning", children: M.save.gone }) : null,
    notice === "changed" ? /* @__PURE__ */ jsx(Callout, { tone: "warning", title: M.save.changedTitle, children: /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
      /* @__PURE__ */ jsx(Text, { size: "sm", children: M.save.changed }),
      /* @__PURE__ */ jsxs(Row, { gap: "xs", children: [
        /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onPress: reloadBase, children: M.save.reload }),
        /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onPress: saveAsCopy, children: M.save.saveAsCopy })
      ] })
    ] }) }) : null
  ] });
}
function idErrorOf(stored, takenIds2) {
  if (stored.mode !== "create") {
    return void 0;
  }
  if (!isSafeAgentProfileId(stored.draft.id)) {
    return M.fields.idInvalid;
  }
  return takenIds2.includes(stored.draft.id) ? M.fields.idTaken : void 0;
}
function ProfileFields(props) {
  const { stored, editable } = props;
  const state = read(loadState);
  const takenIds2 = state.status === "ready" ? state.catalog.takenIds : [];
  const { draft } = stored;
  const idError = idErrorOf(stored, takenIds2);
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    stored.mode === "create" ? /* @__PURE__ */ jsx(Field, { label: M.fields.id, description: M.fields.idHint, error: idError, children: /* @__PURE__ */ jsx(
      Input,
      {
        label: M.fields.id,
        labelHidden: true,
        value: draft.id,
        maxLength: 64,
        invalid: idError !== void 0,
        disabled: !editable,
        onChange: setId
      }
    ) }) : /* @__PURE__ */ jsxs(Text, { size: "xs", muted: true, children: [
      M.fields.id,
      ": ",
      draft.id
    ] }),
    /* @__PURE__ */ jsx(Field, { label: M.fields.name, error: draft.name.trim() ? void 0 : M.fields.nameRequired, children: /* @__PURE__ */ jsx(
      Input,
      {
        label: M.fields.name,
        labelHidden: true,
        value: draft.name,
        maxLength: 200,
        invalid: !draft.name.trim(),
        disabled: !editable,
        onChange: setName
      }
    ) }),
    /* @__PURE__ */ jsx(
      Input,
      {
        label: M.fields.group,
        value: draft.group ?? "",
        maxLength: 200,
        disabled: !editable,
        onChange: (value) => setText("group", value)
      }
    ),
    /* @__PURE__ */ jsx(
      Textarea,
      {
        label: M.fields.description,
        value: draft.description ?? "",
        rows: 3,
        maxLength: 4e3,
        disabled: !editable,
        onChange: (value) => setText("description", value)
      }
    ),
    /* @__PURE__ */ jsx(
      Textarea,
      {
        label: M.fields.permissionsNote,
        value: draft.permissionsNote ?? "",
        rows: 2,
        maxLength: 4e3,
        disabled: !editable,
        onChange: (value) => setText("permissionsNote", value)
      }
    ),
    /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: M.unchangedNote })
  ] });
}
function PluginModeRow(props) {
  return /* @__PURE__ */ jsxs(Row, { justify: "between", align: "center", gap: "xs", wrap: true, children: [
    /* @__PURE__ */ jsx(Badge, { tone: props.custom ? "accent" : "neutral", children: props.custom ? M.plugins.mode.custom : M.plugins.mode.default }),
    props.custom ? /* @__PURE__ */ jsx(Button, { size: "sm", variant: "ghost", disabled: !props.editable, onPress: backToClaudeDefault, children: M.plugins.backToDefault }) : null
  ] });
}

// fork-plugins/agent-profile-editor/src/panel-save.tsx
function SaveSection(props) {
  const { stored, save, dirty } = props;
  const creating = stored.mode === "create";
  const saving = save.status === "saving";
  const canSave = !saving && stored.draft.name.trim() !== "" && props.idError === void 0 && (creating || dirty);
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    /* @__PURE__ */ jsxs(Row, { gap: "xs", children: [
      /* @__PURE__ */ jsx(Button, { disabled: !canSave, onPress: () => void saveDraft(), children: saving ? M.save.saving : creating ? M.save.create : M.save.save }),
      /* @__PURE__ */ jsx(Button, { variant: "outline", disabled: saving || !dirty, onPress: discardChanges, children: M.save.discard })
    ] }),
    save.status === "saved" ? /* @__PURE__ */ jsx(Callout, { tone: "success", children: M.save.saved }) : null,
    save.status === "refused" ? /* @__PURE__ */ jsx(Callout, { tone: "danger", title: M.save.failureTitle, children: M.save.reasons[save.reason] }) : null,
    save.status === "failed" ? /* @__PURE__ */ jsx(Callout, { tone: "danger", title: M.save.failureTitle, children: M.save.requestFailed[save.error.kind] }) : null,
    /* @__PURE__ */ jsxs(Text, { size: "xs", muted: true, children: [
      M.tipsBasis,
      props.usageNote ? ` ${props.usageNote}` : ""
    ] })
  ] });
}

// fork-plugins/agent-profile-editor/src/panel-mcp-form.tsx
var PLACEHOLDER = {
  name: "github",
  command: "npx",
  args: "-y\n@modelcontextprotocol/server-github",
  env: "GITHUB_TOKEN=${GITHUB_TOKEN}",
  url: "https://mcp.example.com/mcp",
  headers: "Authorization: Bearer ${API_TOKEN}"
};
var isServerType = (value) => NEW_MCP_SERVER_TYPES.some((type) => type === value);
function nameProblem(problem) {
  if (problem === "invalid") {
    return M.mcp.add.problems.nameInvalid;
  }
  return problem === "taken" ? M.mcp.add.problems.nameTaken : void 0;
}
function urlProblem2(problem) {
  if (problem === "invalid") {
    return M.mcp.add.problems.urlInvalid;
  }
  return problem === "credentials" ? M.mcp.add.problems.urlCredentials : void 0;
}
function McpServerForm(props) {
  const { form, takenNames } = props;
  const parsed = parseNewMcpServerForm(form, takenNames);
  const problems = parsed.ok ? {} : parsed.problems;
  const stdio = form.type === "stdio";
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    /* @__PURE__ */ jsx(Heading, { level: 3, children: M.mcp.add.title }),
    /* @__PURE__ */ jsx(
      Field,
      {
        label: M.mcp.add.name,
        description: M.mcp.add.nameHint,
        error: nameProblem(problems.name),
        children: /* @__PURE__ */ jsx(
          Input,
          {
            label: M.mcp.add.name,
            labelHidden: true,
            value: form.name,
            placeholder: PLACEHOLDER.name,
            maxLength: 64,
            invalid: problems.name !== void 0,
            onChange: (name) => editMcpServerForm({ name })
          }
        )
      }
    ),
    /* @__PURE__ */ jsx(
      Select,
      {
        label: M.mcp.add.type,
        value: form.type,
        options: NEW_MCP_SERVER_TYPES.map((type) => ({
          value: type,
          label: M.mcp.add.types[type]
        })),
        onChange: (type) => isServerType(type) ? editMcpServerForm({ type }) : void 0
      }
    ),
    stdio ? /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
      /* @__PURE__ */ jsx(
        Input,
        {
          label: M.mcp.add.command,
          value: form.command,
          placeholder: PLACEHOLDER.command,
          maxLength: 2e3,
          onChange: (command) => editMcpServerForm({ command })
        }
      ),
      /* @__PURE__ */ jsx(Field, { label: M.mcp.add.args, error: problems.args ? M.mcp.add.problems.args : void 0, children: /* @__PURE__ */ jsx(
        Textarea,
        {
          label: M.mcp.add.args,
          labelHidden: true,
          value: form.args,
          placeholder: PLACEHOLDER.args,
          rows: 3,
          invalid: problems.args !== void 0,
          onChange: (args) => editMcpServerForm({ args })
        }
      ) }),
      /* @__PURE__ */ jsx(Field, { label: M.mcp.add.env, error: problems.env ? M.mcp.add.problems.env : void 0, children: /* @__PURE__ */ jsx(
        Textarea,
        {
          label: M.mcp.add.env,
          labelHidden: true,
          value: form.env,
          placeholder: PLACEHOLDER.env,
          rows: 2,
          invalid: problems.env !== void 0,
          onChange: (env2) => editMcpServerForm({ env: env2 })
        }
      ) })
    ] }) : /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
      /* @__PURE__ */ jsx(Field, { label: M.mcp.add.url, error: urlProblem2(problems.url), children: /* @__PURE__ */ jsx(
        Input,
        {
          label: M.mcp.add.url,
          labelHidden: true,
          value: form.url,
          placeholder: PLACEHOLDER.url,
          maxLength: 2e3,
          invalid: problems.url !== void 0,
          onChange: (url) => editMcpServerForm({ url })
        }
      ) }),
      /* @__PURE__ */ jsx(
        Field,
        {
          label: M.mcp.add.headers,
          error: problems.headers ? M.mcp.add.problems.headers : void 0,
          children: /* @__PURE__ */ jsx(
            Textarea,
            {
              label: M.mcp.add.headers,
              labelHidden: true,
              value: form.headers,
              placeholder: PLACEHOLDER.headers,
              rows: 2,
              invalid: problems.headers !== void 0,
              onChange: (headers) => editMcpServerForm({ headers })
            }
          )
        }
      )
    ] }),
    /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: M.mcp.add.secretsHint }),
    /* @__PURE__ */ jsxs(Row, { gap: "xs", wrap: true, children: [
      /* @__PURE__ */ jsx(Button, { size: "sm", disabled: !parsed.ok, onPress: () => submitMcpServerForm(takenNames), children: M.mcp.add.submit }),
      /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onPress: closeMcpServerForm, children: M.mcp.add.cancel })
    ] })
  ] });
}

// fork-plugins/agent-profile-editor/src/panel-switches.tsx
function pluginDelta(row, locale) {
  const parts = [];
  if (row.measuredDelta !== null) {
    parts.push(M.delta.measured(formatTokens(row.measuredDelta, locale)));
  } else if (row.status === "measuring") {
    parts.push(M.delta.measuring);
  } else if (row.status === "failed") {
    parts.push(M.delta.failed);
  }
  if (row.estimatedDelta > 0) {
    parts.push(M.delta.estimated(formatTokens(row.estimatedDelta, locale)));
  }
  return parts.length > 0 ? parts.join(" \xB7 ") : M.delta.none;
}
function organizationBadge(row) {
  if (row.required) {
    return M.plugins.organizationRequired;
  }
  return row.onInClaude ? M.plugins.organization : M.plugins.organizationOff;
}
function PluginRow(props) {
  const { row, tip } = props;
  return /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
    /* @__PURE__ */ jsxs(Row, { justify: "between", align: "center", gap: "sm", wrap: true, children: [
      /* @__PURE__ */ jsx(
        Switch,
        {
          label: row.name,
          checked: row.on,
          disabled: !props.editable || row.required,
          onChange: (on2) => togglePlugin(row.id, on2)
        }
      ),
      /* @__PURE__ */ jsxs(Row, { gap: "xs", align: "center", children: [
        row.synced ? /* @__PURE__ */ jsx(Badge, { tone: "neutral", children: organizationBadge(row) }) : null,
        row.notInstalled && props.inventoryKnown ? /* @__PURE__ */ jsx(Badge, { tone: "warning", children: M.plugins.notInstalled }) : null
      ] })
    ] }),
    /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: row.notInstalled || !props.weightsKnown ? M.delta.none : pluginDelta(row, props.locale) }),
    tip ? /* @__PURE__ */ jsx(Row, { children: /* @__PURE__ */ jsx(Badge, { tone: "warning", children: M.tip.badge(tip.runs) }) }) : null
  ] });
}
function PluginSwitches(props) {
  const { rows, stored, editable } = props;
  const custom = stored.draft.enabledPlugins !== null;
  const switchable = editable && (props.inventoryKnown || custom);
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    /* @__PURE__ */ jsx(Heading, { level: 2, children: M.plugins.title }),
    /* @__PURE__ */ jsx(PluginModeRow, { custom, editable }),
    !custom && !stored.pluginListNoted && editable ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: M.plugins.firstSwitchNote }) : null,
    rows.plugins.length === 0 ? /* @__PURE__ */ jsx(Text, { muted: true, children: M.plugins.empty }) : null,
    rows.plugins.map((row) => /* @__PURE__ */ jsx(
      PluginRow,
      {
        row,
        editable: switchable,
        inventoryKnown: props.inventoryKnown,
        weightsKnown: props.inventoryKnown,
        tip: props.tips[row.id],
        locale: props.locale
      },
      row.id
    ))
  ] });
}
function mcpNote(row) {
  if (row.source === "plugin") {
    return M.mcp.fromPlugin;
  }
  if (row.source === "new") {
    return M.mcp.newServer;
  }
  if (row.source === "account") {
    return M.mcp.fromAccount;
  }
  return row.source === "workspace" ? M.mcp.fromWorkspace : null;
}
function recopySourceNote(source, workspace) {
  if (source?.kind === "workspace") {
    const name = source.cwd === workspace.cwd ? workspace.name : null;
    return M.mcp.recopy.fromWorkspace(name ?? source.cwd);
  }
  return source?.kind === "plugin" ? M.mcp.recopy.fromPlugin(source.pluginId) : null;
}
function McpCopyState(props) {
  const { row, commandChanged } = props;
  const pending = row.recopy === true && row.on;
  if (!row.stale && !pending) {
    return null;
  }
  const note = recopySourceNote(props.source, props.workspace);
  return /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
    /* @__PURE__ */ jsxs(Row, { gap: "xs", align: "center", wrap: true, children: [
      /* @__PURE__ */ jsx(Badge, { tone: pending ? "accent" : commandChanged ? "danger" : "warning", children: pending ? M.mcp.recopy.pending : M.mcp.recopy.stale }),
      props.editable && row.on ? /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", onPress: () => recopyMcp(row.name, !pending), children: pending ? M.mcp.recopy.keep : M.mcp.recopy.copy }) : null
    ] }),
    commandChanged ? /* @__PURE__ */ jsx(Text, { size: "xs", tone: "danger", children: M.mcp.recopy.commandChanged }) : null,
    note ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: note }) : null
  ] });
}
function McpSwitches(props) {
  const { rows, stored, editable, locale } = props;
  const strict = stored.draft.mcpServerNames !== null;
  const difference = rows.strict.estimatedWithoutStrict - rows.strict.estimatedWithStrict;
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    /* @__PURE__ */ jsx(Heading, { level: 2, children: M.mcp.title }),
    /* @__PURE__ */ jsx(
      Switch,
      {
        label: M.mcp.strictLabel,
        checked: strict,
        disabled: !editable,
        onChange: setStrictMcp
      }
    ),
    /* @__PURE__ */ jsxs(Text, { size: "xs", muted: true, children: [
      M.mcp.strictHint,
      props.weightsKnown && difference !== 0 ? ` ${difference > 0 ? M.mcp.strictSaves(formatTokens(difference, locale)) : M.mcp.strictCosts(formatTokens(-difference, locale))}` : ""
    ] }),
    stored.draft.profileMcpServerNames.length === 0 && stored.draft.mcpServerNames?.length === 0 ? /* @__PURE__ */ jsx(Callout, { tone: "neutral", children: M.mcp.noProfileServers }) : null,
    rows.mcp.length > 0 ? /* @__PURE__ */ jsx(Separator, {}) : null,
    rows.mcp.map((row) => (
      // Note under the switch, like the plugin rows: side by side they overlap in a 320 px sidebar (#107).
      /* @__PURE__ */ jsxs(Stack, { gap: "xs", children: [
        /* @__PURE__ */ jsx(
          Switch,
          {
            label: row.name,
            checked: row.on,
            disabled: !editable || !row.switchable,
            onChange: (on2) => toggleMcp(row.name, on2)
          }
        ),
        /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: [
          mcpNote(row),
          row.unapproved ? M.mcp.unapproved : null,
          !row.on && row.source !== "profile" ? M.mcp.notLoaded : null,
          props.weightsKnown && row.estimatedDelta > 0 ? M.delta.estimated(formatTokens(row.estimatedDelta, locale)) : null
        ].filter((part) => part !== null).join(" \xB7 ") }),
        /* @__PURE__ */ jsx(
          McpCopyState,
          {
            row,
            editable,
            source: (row.recopy ? stored.draft.mcpServerSources?.[row.name] : void 0) ?? props.staleSources[row.name],
            commandChanged: recopyChangesCommand(
              props.staleSources[row.name],
              props.staleKeys[row.name]
            ),
            workspace: props.workspace
          }
        )
      ] }, `${row.source}:${row.name}`)
    )),
    strict && editable ? /* @__PURE__ */ jsx(AddMcpServer, { rows }) : null,
    /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: strict ? M.mcp.copyNote : M.mcp.readOnlyNote })
  ] });
}
function AddMcpServer(props) {
  const form = read(mcpServerForm);
  if (!form) {
    return /* @__PURE__ */ jsx(Row, { children: /* @__PURE__ */ jsx(Button, { size: "sm", variant: "outline", icon: "add", onPress: openMcpServerForm, children: M.mcp.add.open }) });
  }
  const taken = new Set(
    props.rows.mcp.filter((row) => row.source !== "new" || row.on).map((row) => row.name)
  );
  return /* @__PURE__ */ jsx(McpServerForm, { form, takenNames: taken });
}

// fork-plugins/agent-profile-editor/src/panel-weight.tsx
function WeightSection(props) {
  const { weights, bar, locale } = props;
  const accountOnly = "scope" in weights.target ? weights.target.reason : null;
  if (weights.status === "unavailable" || !bar) {
    return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
      /* @__PURE__ */ jsx(Heading, { level: 2, children: M.weight.title }),
      /* @__PURE__ */ jsx(Callout, { tone: "warning", title: M.weight.unavailableTitle, children: weights.status === "unavailable" ? M.weight.unavailable[weights.error.kind] : M.weight.unavailable.failed })
    ] });
  }
  const total = bar.measured + bar.estimated;
  const prefix = bar.atLeast ? `${M.weight.atLeast} ` : "";
  const measuring = weights.reading.pending.filter(
    (id) => !weights.reading.failed.includes(id)
  ).length;
  return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
    /* @__PURE__ */ jsx(Heading, { level: 2, children: M.weight.title }),
    /* @__PURE__ */ jsx(Progress, { label: M.weight.total, value: bar.percent }),
    /* @__PURE__ */ jsx(WeightLine, { label: M.weight.total, value: `${prefix}${formatTokens(total, locale)}`, strong: true }),
    /* @__PURE__ */ jsx(
      WeightLine,
      {
        label: M.weight.measured,
        value: `${prefix}${formatTokens(bar.measured, locale)}`
      }
    ),
    /* @__PURE__ */ jsx(WeightLine, { label: M.weight.estimated, value: formatTokens(bar.estimated, locale) }),
    bar.atLeast ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: M.weight.measuring(measuring) }) : null,
    bar.failedPlugins.length > 0 ? /* @__PURE__ */ jsx(Text, { size: "xs", tone: "warning", children: M.weight.failed(bar.failedPlugins.length) }) : null,
    bar.unknownPlugins.length > 0 ? /* @__PURE__ */ jsx(Text, { size: "xs", tone: "warning", children: M.weight.unknown(bar.unknownPlugins.length) }) : null,
    bar.unmeasuredPluginDirs > 0 ? /* @__PURE__ */ jsx(Text, { size: "xs", muted: true, children: M.weight.dirs(bar.unmeasuredPluginDirs) }) : null,
    accountOnly ? /* @__PURE__ */ jsxs(Text, { size: "xs", muted: true, children: [
      M.weight.accountOnly[accountOnly],
      " ",
      M.weight.mcpJsonNote
    ] }) : null
  ] });
}
function WeightLine(props) {
  const weight = props.strong ? "semibold" : "regular";
  return /* @__PURE__ */ jsxs(Box, { direction: "row", justify: "between", align: "start", gap: "sm", children: [
    /* @__PURE__ */ jsx(Box, { grow: true, shrink: true, children: /* @__PURE__ */ jsx(Text, { weight, muted: !props.strong, children: props.label }) }),
    /* @__PURE__ */ jsx(Box, { shrink: false, children: /* @__PURE__ */ jsx(Text, { weight, children: props.value }) })
  ] });
}

// fork-plugins/agent-profile-editor/src/panel.tsx
var WEIGHT_POLL_MS = 3e3;
function setup(ctx) {
  void refreshSnapshot().then(() => Promise.all([ensureUsage(), applyEditorTarget()]));
  const timer = setInterval(() => {
    if (weightsArePending()) {
      void refreshWeights();
    }
  }, WEIGHT_POLL_MS);
  let seen;
  ctx.subscriptions.push(
    { dispose: () => clearInterval(timer) },
    // The universe panel's "Open in editor" and the start picker's "Edit profiles" name the profile to show.
    plugin.on("editor.focusProfile", () => void applyEditorTarget()),
    // Another workspace means another folder to weigh against. The first event is the current
    // context, which the snapshot above already used; terminal changes do not move the folder.
    on("workspace.changed", ({ context }) => {
      const workspace = context ? `${context.workspaceId ?? ""}|${context.branch}|${context.displayName}` : "";
      const moved = seen !== void 0 && seen !== workspace;
      seen = workspace;
      if (moved) {
        void refreshSnapshot();
      }
    })
  );
}
function Editor() {
  const state = read(loadState);
  const stored = read(storedDraft);
  if (state.status !== "ready") {
    return null;
  }
  if (!stored) {
    return /* @__PURE__ */ jsx(EmptyState, { title: M.noProfiles, description: M.noProfilesHint, icon: "agent", children: /* @__PURE__ */ jsx(Button, { onPress: () => requestSwitch({ kind: "new" }), children: M.newProfile }) });
  }
  const locale = env.locale;
  const entry = entryOf(state.catalog.entries, stored.mode === "update" ? stored.baseId : null);
  const editability = entry?.editability ?? { kind: "editable" };
  const editable = editability.kind === "editable";
  const { reading, known } = weightReadingOf(state);
  const staleSources = staleMcpCopiesOf(state, stored.baseId);
  const workspaceCwd = workspaceCwdOf(state);
  const rows = profileEditorSwitchRows(
    stored.draft,
    reading,
    workspaceCwd,
    Object.keys(staleSources)
  );
  const bar = state.weights.status === "ready" ? profileWeightBar(stored.draft, reading) : null;
  const usage = read(usageState);
  const tips = usage !== null && usage !== "loading" && usage.status === "ready" ? unusedPluginTips(
    { runs: usage.runs },
    {
      profileIds: [stored.draft.id, ...stored.baseId ? [stored.baseId] : []],
      pluginIds: reading.inventory.plugins.map((plugin2) => plugin2.id)
    }
  ) : {};
  const usageNote = usage !== null && usage !== "loading" && usage.status === "unavailable" ? M.usageUnavailable : null;
  return /* @__PURE__ */ jsxs(Stack, { gap: "md", children: [
    /* @__PURE__ */ jsx(ProfileHeader, { entries: state.catalog.entries, stored, editability }),
    /* @__PURE__ */ jsx(DraftNotices, {}),
    /* @__PURE__ */ jsx(ProfileFields, { stored, editable }),
    /* @__PURE__ */ jsx(Separator, {}),
    /* @__PURE__ */ jsx(WeightSection, { weights: state.weights, bar, locale }),
    /* @__PURE__ */ jsx(Separator, {}),
    /* @__PURE__ */ jsx(
      PluginSwitches,
      {
        rows,
        stored,
        editable,
        inventoryKnown: known,
        tips,
        locale
      }
    ),
    /* @__PURE__ */ jsx(Separator, {}),
    /* @__PURE__ */ jsx(
      McpSwitches,
      {
        rows,
        stored,
        editable,
        weightsKnown: known,
        locale,
        staleSources,
        staleKeys: staleMcpCopyKeysOf(state, stored.baseId),
        workspace: { cwd: workspaceCwd, name: state.workspaceName }
      }
    ),
    /* @__PURE__ */ jsx(Separator, {}),
    editable ? /* @__PURE__ */ jsx(
      SaveSection,
      {
        stored,
        save: read(saveState),
        dirty: isDraftDirty(stored),
        idError: idErrorOf(stored, state.catalog.takenIds),
        usageNote
      }
    ) : null
  ] });
}
function loadFailedText(error) {
  const cause = refusalCause(error);
  return cause ? M.loadRefused[cause] : M.loadFailed[error.kind];
}
function Panel() {
  const state = read(loadState);
  if (state.status === "loading") {
    return /* @__PURE__ */ jsx(Spinner, { label: M.loading });
  }
  if (state.status === "failed") {
    return /* @__PURE__ */ jsxs(Stack, { gap: "sm", children: [
      /* @__PURE__ */ jsx(Callout, { tone: "danger", title: M.title, children: loadFailedText(state.error) }),
      /* @__PURE__ */ jsx(Button, { variant: "outline", onPress: () => void refreshSnapshot(), children: M.retry })
    ] });
  }
  return /* @__PURE__ */ jsx(Editor, {});
}
export {
  Panel as default,
  setup
};
