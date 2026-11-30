// Built from src/worker.ts by build.mjs. Do not edit.

// src/shared/file-access/wsl-paths.ts
var SLASH_CHAR_CODE = "/".charCodeAt(0);
var BACKSLASH_CHAR_CODE = "\\".charCodeAt(0);
function isPathSeparatorCharCode(charCode) {
  return charCode === SLASH_CHAR_CODE || charCode === BACKSLASH_CHAR_CODE;
}
function parseWslUncPath(path) {
  if (!isPathSeparatorCharCode(path.charCodeAt(0)) || !isPathSeparatorCharCode(path.charCodeAt(1))) {
    return null;
  }
  const normalized = path.includes("\\") ? path.replace(/\\/g, "/") : path;
  const match = normalized.match(/^\/\/(wsl\.localhost|wsl\$)\/([^/]+)(\/.*)?$/i);
  if (!match) {
    return null;
  }
  return {
    distro: match[2],
    linuxPath: match[3] || "/"
  };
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

// src/main/claude/agent-profile/editor-plugin/runtime-rpc.ts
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

// src/main/claude/agent-profile/editor-plugin/editor-request-error.ts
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

// fork-plugins/agent-profile-editor/src/worker.ts
var CATALOG_TIMEOUT_MS = 15e3;
var SAVE_TIMEOUT_MS = 15e3;
var WEIGHTS_TIMEOUT_MS = 3e4;
var USAGE_TIMEOUT_MS = 6e4;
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
      plugins: reading.inventory.plugins.map(({ id, name, scope, enabled, mcpServers }) => ({
        id,
        name,
        scope,
        enabled,
        mcpServers
      }))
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
function activate(orca) {
  orca.panels.handle("editor.snapshot", async () => {
    const workspace = await focusedWorkspace(orca);
    const [catalog, weights] = await Promise.all([
      callRuntime(
        "claudePlugins.profileEditorCatalog",
        {},
        CATALOG_TIMEOUT_MS
      ).then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, error: failureFromRuntimeError(error) })
      ),
      readWeights(workspace)
    ]);
    if (!catalog.ok) {
      return { ok: false, error: catalog.error };
    }
    const snapshot = {
      catalog: catalog.value,
      weights,
      workspaceName: workspace?.name ?? null
    };
    return { ok: true, snapshot };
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
}
export {
  activate as default
};
