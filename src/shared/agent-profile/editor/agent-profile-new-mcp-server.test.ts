import { describe, expect, it } from 'vitest'
import {
  checkNewMcpServerConfig,
  claudeConfigOfNewMcpServer,
  EMPTY_NEW_MCP_SERVER_FORM,
  parseNewMcpServerForm,
  type NewMcpServerForm
} from './agent-profile-new-mcp-server'

const form = (extra: Partial<NewMcpServerForm>): NewMcpServerForm => ({
  ...EMPTY_NEW_MCP_SERVER_FORM,
  ...extra
})
const none = new Set<string>()

describe('parseNewMcpServerForm', () => {
  it('turns a stdio form into a config, one argument and one variable per line', () => {
    expect(
      parseNewMcpServerForm(
        form({
          name: ' github ',
          command: ' npx ',
          args: '-y\n\n @modelcontextprotocol/server-github \r\n',
          env: 'GITHUB_TOKEN=${GITHUB_TOKEN}\n'
        }),
        none
      )
    ).toEqual({
      ok: true,
      name: 'github',
      config: {
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: { GITHUB_TOKEN: '${GITHUB_TOKEN}' }
      }
    })
  })

  it('turns an http form into a config and accepts a scheme before the reference', () => {
    expect(
      parseNewMcpServerForm(
        form({
          name: 'tracker',
          type: 'http',
          url: 'https://mcp.example.com/mcp',
          headers: 'Authorization: Bearer ${TRACKER_TOKEN}\nX-Team: ${TEAM}'
        }),
        none
      )
    ).toEqual({
      ok: true,
      name: 'tracker',
      config: {
        type: 'http',
        url: 'https://mcp.example.com/mcp',
        headers: { Authorization: 'Bearer ${TRACKER_TOKEN}', 'X-Team': '${TEAM}' }
      }
    })
  })

  it('refuses a secret written out in env or headers, and a default after the variable', () => {
    for (const env of [
      'TOKEN=ghp_abc123',
      'TOKEN=${TOKEN:-ghp_abc123}',
      'TOKEN=x${TOKEN}',
      'TOKEN'
    ]) {
      expect(parseNewMcpServerForm(form({ name: 'a', command: 'x', env }), none)).toEqual({
        ok: false,
        problems: { env: 'format' }
      })
    }
    for (const headers of [
      'Authorization: Bearer abc123',
      'Authorization: abc ${T} x',
      'X: ${T}${U}'
    ]) {
      expect(
        parseNewMcpServerForm(form({ name: 'a', type: 'sse', url: 'https://x', headers }), none)
      ).toEqual({ ok: false, problems: { headers: 'format' } })
    }
  })

  it('refuses credentials in the URL and anything but http or https', () => {
    expect(
      parseNewMcpServerForm(form({ name: 'a', type: 'http', url: 'https://me:pw@x.test' }), none)
    ).toEqual({ ok: false, problems: { url: 'credentials' } })
    for (const url of ['ftp://x.test', 'not a url', 'file:///etc/passwd']) {
      expect(parseNewMcpServerForm(form({ name: 'a', type: 'http', url }), none)).toEqual({
        ok: false,
        problems: { url: 'invalid' }
      })
    }
  })

  it('refuses a token written out in the arguments, named by its flag, and takes a reference', () => {
    for (const args of [
      '--api-key=sk-live-123',
      '--token\nghp_abc123',
      '-y\nx\n--GITHUB_TOKEN\nghp_abc123',
      '--client.secret=abc'
    ]) {
      expect(parseNewMcpServerForm(form({ name: 'a', command: 'x', args }), none)).toEqual({
        ok: false,
        problems: { args: 'secret' }
      })
    }
    for (const args of [
      '--api-key=${API_KEY}',
      '--token\n${GH_TOKEN}',
      '--max-tokens\n4000',
      '--token-file\n/run/token',
      '--token\n--verbose',
      '--api-key='
    ]) {
      expect(parseNewMcpServerForm(form({ name: 'a', command: 'x', args }), none).ok, args).toBe(
        true
      )
    }
  })

  it('refuses a token parameter in the URL unless it is a reference', () => {
    for (const url of [
      'https://mcp.example.com/mcp?api_key=sk-live-123',
      'https://x.test/mcp?x=1&access_token=abc',
      'https://x.test/mcp?Key=abc'
    ]) {
      expect(parseNewMcpServerForm(form({ name: 'a', type: 'http', url }), none)).toEqual({
        ok: false,
        problems: { url: 'credentials' }
      })
    }
    for (const url of [
      'https://mcp.example.com/mcp?api_key=${API_KEY}',
      'https://x.test/mcp?max_tokens=100&transport=sse',
      'https://x.test/mcp?token='
    ]) {
      expect(parseNewMcpServerForm(form({ name: 'a', type: 'http', url }), none).ok, url).toBe(true)
    }
  })

  it('names unusable and taken names, and is not ok while a required field is empty', () => {
    expect(parseNewMcpServerForm(form({ name: 'a b', command: 'x' }), none)).toEqual({
      ok: false,
      problems: { name: 'invalid' }
    })
    expect(parseNewMcpServerForm(form({ name: 'repo', command: 'x' }), new Set(['repo']))).toEqual({
      ok: false,
      problems: { name: 'taken' }
    })
    // Nothing typed yet is not an error to show, but there is nothing to add either.
    expect(parseNewMcpServerForm(form({ name: 'a' }), none)).toEqual({ ok: false, problems: {} })
    expect(parseNewMcpServerForm(form({ command: 'x' }), none)).toEqual({ ok: false, problems: {} })
  })
})

describe('checkNewMcpServerConfig', () => {
  it('is what main runs on a sent config: the same rules, no extra keys', () => {
    const stdio = { type: 'stdio', command: 'x', args: [], env: { T: '${T}' } }
    expect(checkNewMcpServerConfig(stdio)).toEqual(stdio)
    expect(checkNewMcpServerConfig({ ...stdio, env: { T: 's3cret' } })).toBeNull()
    expect(checkNewMcpServerConfig({ ...stdio, cwd: '/x' })).toBeNull()
    expect(checkNewMcpServerConfig({ ...stdio, command: '  ' })).toBeNull()
    expect(checkNewMcpServerConfig({ ...stdio, args: ['--token', 'ghp_abc'] })).toBeNull()
    const http = { type: 'http', url: 'https://x.test', headers: { A: 'Bearer ${T}' } }
    expect(checkNewMcpServerConfig(http)).toEqual(http)
    expect(checkNewMcpServerConfig({ ...http, headers: { A: 'Bearer s3cret' } })).toBeNull()
    expect(checkNewMcpServerConfig({ ...http, url: 'https://u:p@x.test' })).toBeNull()
    expect(checkNewMcpServerConfig({ ...http, url: 'https://x.test/?api_key=sk' })).toBeNull()
    expect(checkNewMcpServerConfig({ ...http, type: 'ws' })).toBeNull()
    expect(checkNewMcpServerConfig('x')).toBeNull()
  })

  it('writes the config the way Claude reads it from --mcp-config, without empty parts', () => {
    expect(claudeConfigOfNewMcpServer({ type: 'stdio', command: 'x', args: [], env: {} })).toEqual({
      command: 'x'
    })
    expect(
      claudeConfigOfNewMcpServer({ type: 'stdio', command: 'x', args: ['a'], env: { T: '${T}' } })
    ).toEqual({ command: 'x', args: ['a'], env: { T: '${T}' } })
    expect(claudeConfigOfNewMcpServer({ type: 'sse', url: 'https://x', headers: {} })).toEqual({
      type: 'sse',
      url: 'https://x'
    })
  })
})
