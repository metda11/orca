import type { ClaudeProfileMcpServer } from '../agent-profile-types'

/**
 * A server the editor creates from its form. Secrets never appear as text: `env` and `headers`
 * hold only `${VAR}` references, which Claude fills from the environment at the start, and so does
 * a token in the arguments or the URL query, recognised by its name (`--api-key`, `access_token`).
 * The panel checks this as the person types; main checks it again before anything is stored.
 */
export type NewMcpServerConfig =
  | { type: 'stdio'; command: string; args: string[]; env: Record<string, string> }
  | { type: 'http' | 'sse'; url: string; headers: Record<string, string> }

export type NewMcpServerType = NewMcpServerConfig['type']

export const NEW_MCP_SERVER_TYPES: readonly NewMcpServerType[] = ['stdio', 'http', 'sse']

/** What the person typed; text lists hold one entry per line. Kept out of the persisted draft. */
export type NewMcpServerForm = {
  name: string
  type: NewMcpServerType
  command: string
  args: string
  env: string
  url: string
  headers: string
}

export type NewMcpServerProblems = {
  name?: 'invalid' | 'taken'
  command?: 'required'
  args?: 'secret'
  url?: 'invalid' | 'credentials'
  env?: 'format'
  headers?: 'format'
}

export const EMPTY_NEW_MCP_SERVER_FORM: NewMcpServerForm = {
  name: '',
  type: 'stdio',
  command: '',
  args: '',
  env: '',
  url: '',
  headers: ''
}

const MAX_TEXT = 2000
const MAX_ENTRIES = 50
const SERVER_NAME = /^[A-Za-z0-9_-]{1,64}$/
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/
const HEADER_NAME = /^[A-Za-z0-9-]{1,100}$/
// Exactly one reference, no `:-default` (a default would be stored as text).
const ENV_VALUE = /^\$\{[A-Za-z_][A-Za-z0-9_]{0,127}\}$/
// `Bearer ${TOKEN}` is how most servers want a token; the scheme word is not a secret.
const HEADER_VALUE = /^(?:[A-Za-z]{1,20} )?\$\{[A-Za-z_][A-Za-z0-9_]{0,127}\}$/
// A name for a secret, case, `-`, `_` and `.` aside: `api_key`, `access-token`, `client_secret`.
// `max_tokens` or `token-file` do not end in one, so their values stay as typed.
const SECRET_NAME_END =
  /(?:token|secret|password|passwd|apikey|accesskey|privatekey|credentials?|signature)$/
const SECRET_NAMES = new Set(['key', 'sig', 'pwd', 'auth'])
// `--token=value`, or `--token` with the value in the next argument.
const FLAG = /^--?([A-Za-z][A-Za-z0-9_.-]*)(?:=([\s\S]*))?$/

/** A name Claude takes as is for the server and its tool names (`mcp__<name>__<tool>`). */
export function isSafeMcpServerName(name: string): boolean {
  return SERVER_NAME.test(name)
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_TEXT

function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key))
}

function referenceMap(
  value: unknown,
  name: RegExp,
  reference: RegExp
): Record<string, string> | null {
  if (!isRecord(value)) {
    return null
  }
  const entries = Object.entries(value)
  if (entries.length > MAX_ENTRIES) {
    return null
  }
  for (const [key, text] of entries) {
    if (!name.test(key) || typeof text !== 'string' || !reference.test(text)) {
      return null
    }
  }
  return Object.fromEntries(entries.map(([key, text]) => [key, String(text)]))
}

function isSecretName(name: string): boolean {
  const plain = name.toLowerCase().replace(/[-_.]/g, '')
  return SECRET_NAMES.has(plain) || SECRET_NAME_END.test(plain)
}

/** A secret's value as text instead of a `${VAR}` reference; nothing given is not a secret. */
const isWrittenOut = (value: string | undefined): boolean =>
  value !== undefined && value !== '' && !ENV_VALUE.test(value)

/**
 * An argument that hands a token over as text: the value of `--api-key=…`, or the argument after
 * `--token` unless it is the next flag. A token under another name is not recognised.
 */
function argsHoldSecret(args: readonly string[]): boolean {
  return args.some((arg, index) => {
    const flag = FLAG.exec(arg)
    if (!flag || !isSecretName(flag[1])) {
      return false
    }
    const next = args[index + 1]
    return isWrittenOut(flag[2] ?? (next?.startsWith('-') ? undefined : next))
  })
}

function urlProblem(url: string): NewMcpServerProblems['url'] | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return 'invalid'
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'invalid'
  }
  // A user, a password or a token parameter in the URL would be stored as text; Claude fills a
  // `${VAR}` in the URL from the environment like one in a header. A token in the path is not seen.
  if (parsed.username || parsed.password) {
    return 'credentials'
  }
  for (const [key, value] of parsed.searchParams) {
    if (isSecretName(key) && isWrittenOut(value)) {
      return 'credentials'
    }
  }
  return null
}

/** The strict check main runs on what the panel sends; null for anything it would not store. */
export function checkNewMcpServerConfig(value: unknown): NewMcpServerConfig | null {
  if (!isRecord(value)) {
    return null
  }
  if (value.type === 'stdio') {
    const { command, args, env } = value
    if (!onlyKeys(value, ['type', 'command', 'args', 'env']) || !isText(command)) {
      return null
    }
    if (!command.trim() || !Array.isArray(args) || args.length > MAX_ENTRIES) {
      return null
    }
    if (!args.every(isText) || argsHoldSecret(args)) {
      return null
    }
    const checkedEnv = referenceMap(env, ENV_NAME, ENV_VALUE)
    return checkedEnv ? { type: 'stdio', command, args: [...args], env: checkedEnv } : null
  }
  if (value.type === 'http' || value.type === 'sse') {
    const { url, headers } = value
    if (!onlyKeys(value, ['type', 'url', 'headers']) || !isText(url) || urlProblem(url) !== null) {
      return null
    }
    const checkedHeaders = referenceMap(headers, HEADER_NAME, HEADER_VALUE)
    return checkedHeaders ? { type: value.type, url, headers: checkedHeaders } : null
  }
  return null
}

/** The config as Claude reads it from `--mcp-config`; empty lists and maps stay out. */
export function claudeConfigOfNewMcpServer(config: NewMcpServerConfig): ClaudeProfileMcpServer {
  if (config.type === 'stdio') {
    return {
      command: config.command,
      ...(config.args.length > 0 ? { args: [...config.args] } : {}),
      ...(Object.keys(config.env).length > 0 ? { env: { ...config.env } } : {})
    }
  }
  return {
    type: config.type,
    url: config.url,
    ...(Object.keys(config.headers).length > 0 ? { headers: { ...config.headers } } : {})
  }
}

const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

function parsePairs(
  text: string,
  separator: '=' | ':',
  name: RegExp,
  reference: RegExp
): Record<string, string> | null {
  const pairs: Record<string, string> = {}
  for (const line of lines(text)) {
    const at = line.indexOf(separator)
    const key = at > 0 ? line.slice(0, at).trim() : ''
    const value = at > 0 ? line.slice(at + 1).trim() : ''
    if (!name.test(key) || !reference.test(value) || Object.hasOwn(pairs, key)) {
      return null
    }
    pairs[key] = value
  }
  return Object.keys(pairs).length > MAX_ENTRIES ? null : pairs
}

export type NewMcpServerFormResult =
  | { ok: true; name: string; config: NewMcpServerConfig }
  | { ok: false; problems: NewMcpServerProblems }

/**
 * The form as a server to add, or what is wrong with it. An empty required field is not a problem
 * to show (nothing typed yet), but it still keeps the result from being ok.
 */
export function parseNewMcpServerForm(
  form: NewMcpServerForm,
  takenNames: ReadonlySet<string>
): NewMcpServerFormResult {
  const problems: NewMcpServerProblems = {}
  let complete = true
  const name = form.name.trim()
  if (!name) {
    complete = false
  } else if (!isSafeMcpServerName(name)) {
    problems.name = 'invalid'
  } else if (takenNames.has(name)) {
    problems.name = 'taken'
  }
  let config: NewMcpServerConfig | null = null
  if (form.type === 'stdio') {
    const command = form.command.trim()
    const args = lines(form.args)
    const env = parsePairs(form.env, '=', ENV_NAME, ENV_VALUE)
    if (!env) {
      problems.env = 'format'
    }
    if (argsHoldSecret(args)) {
      problems.args = 'secret'
    }
    if (!command) {
      complete = false
    }
    if (env && command && !problems.args) {
      config = { type: 'stdio', command, args, env }
    }
  } else {
    const url = form.url.trim()
    const headers = parsePairs(form.headers, ':', HEADER_NAME, HEADER_VALUE)
    if (!headers) {
      problems.headers = 'format'
    }
    const problem = url ? urlProblem(url) : null
    if (!url) {
      complete = false
    } else if (problem) {
      problems.url = problem
    }
    if (headers && url && !problem) {
      config = { type: form.type, url, headers }
    }
  }
  const checked = config ? checkNewMcpServerConfig(config) : null
  if (!complete || Object.keys(problems).length > 0 || !checked) {
    return { ok: false, problems }
  }
  return { ok: true, name, config: checked }
}
