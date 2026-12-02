// The form for a new MCP server. It lives in a panel atom that is not persisted; only a server that
// passes the same check main runs (env and header values, and a token named in the arguments or the
// URL query, as `${VAR}` references) enters the draft.
import { Button, Field, Heading, Input, Row, Select, Stack, Text, Textarea } from './orca-api'
import {
  NEW_MCP_SERVER_TYPES,
  parseNewMcpServerForm,
  type NewMcpServerForm,
  type NewMcpServerProblems,
  type NewMcpServerType
} from '../../../src/shared/agent-profile/editor/agent-profile-new-mcp-server'
import { M } from './messages'
import { closeMcpServerForm, editMcpServerForm, submitMcpServerForm } from './panel-draft-edits'

// Examples, not texts: the same in every language.
const PLACEHOLDER = {
  name: 'github',
  command: 'npx',
  args: '-y\n@modelcontextprotocol/server-github',
  env: 'GITHUB_TOKEN=${GITHUB_TOKEN}',
  url: 'https://mcp.example.com/mcp',
  headers: 'Authorization: Bearer ${API_TOKEN}'
}

const isServerType = (value: string): value is NewMcpServerType =>
  NEW_MCP_SERVER_TYPES.some((type) => type === value)

function nameProblem(problem: NewMcpServerProblems['name']): string | undefined {
  if (problem === 'invalid') {
    return M.mcp.add.problems.nameInvalid
  }
  return problem === 'taken' ? M.mcp.add.problems.nameTaken : undefined
}

function urlProblem(problem: NewMcpServerProblems['url']): string | undefined {
  if (problem === 'invalid') {
    return M.mcp.add.problems.urlInvalid
  }
  return problem === 'credentials' ? M.mcp.add.problems.urlCredentials : undefined
}

export function McpServerForm(props: { form: NewMcpServerForm; takenNames: ReadonlySet<string> }) {
  const { form, takenNames } = props
  const parsed = parseNewMcpServerForm(form, takenNames)
  const problems = parsed.ok ? {} : parsed.problems
  const stdio = form.type === 'stdio'
  return (
    <Stack gap="sm">
      <Heading level={3}>{M.mcp.add.title}</Heading>
      <Field
        label={M.mcp.add.name}
        description={M.mcp.add.nameHint}
        error={nameProblem(problems.name)}
      >
        <Input
          label={M.mcp.add.name}
          labelHidden
          value={form.name}
          placeholder={PLACEHOLDER.name}
          maxLength={64}
          invalid={problems.name !== undefined}
          onChange={(name) => editMcpServerForm({ name })}
        />
      </Field>
      <Select
        label={M.mcp.add.type}
        value={form.type}
        options={NEW_MCP_SERVER_TYPES.map((type) => ({
          value: type,
          label: M.mcp.add.types[type]
        }))}
        onChange={(type) => (isServerType(type) ? editMcpServerForm({ type }) : undefined)}
      />
      {stdio ? (
        <Stack gap="sm">
          <Input
            label={M.mcp.add.command}
            value={form.command}
            placeholder={PLACEHOLDER.command}
            maxLength={2000}
            onChange={(command) => editMcpServerForm({ command })}
          />
          <Field label={M.mcp.add.args} error={problems.args ? M.mcp.add.problems.args : undefined}>
            <Textarea
              label={M.mcp.add.args}
              labelHidden
              value={form.args}
              placeholder={PLACEHOLDER.args}
              rows={3}
              invalid={problems.args !== undefined}
              onChange={(args) => editMcpServerForm({ args })}
            />
          </Field>
          <Field label={M.mcp.add.env} error={problems.env ? M.mcp.add.problems.env : undefined}>
            <Textarea
              label={M.mcp.add.env}
              labelHidden
              value={form.env}
              placeholder={PLACEHOLDER.env}
              rows={2}
              invalid={problems.env !== undefined}
              onChange={(env) => editMcpServerForm({ env })}
            />
          </Field>
        </Stack>
      ) : (
        <Stack gap="sm">
          <Field label={M.mcp.add.url} error={urlProblem(problems.url)}>
            <Input
              label={M.mcp.add.url}
              labelHidden
              value={form.url}
              placeholder={PLACEHOLDER.url}
              maxLength={2000}
              invalid={problems.url !== undefined}
              onChange={(url) => editMcpServerForm({ url })}
            />
          </Field>
          <Field
            label={M.mcp.add.headers}
            error={problems.headers ? M.mcp.add.problems.headers : undefined}
          >
            <Textarea
              label={M.mcp.add.headers}
              labelHidden
              value={form.headers}
              placeholder={PLACEHOLDER.headers}
              rows={2}
              invalid={problems.headers !== undefined}
              onChange={(headers) => editMcpServerForm({ headers })}
            />
          </Field>
        </Stack>
      )}
      <Text size="xs" muted>
        {M.mcp.add.secretsHint}
      </Text>
      <Row gap="xs" wrap>
        <Button size="sm" disabled={!parsed.ok} onPress={() => submitMcpServerForm(takenNames)}>
          {M.mcp.add.submit}
        </Button>
        <Button size="sm" variant="outline" onPress={closeMcpServerForm}>
          {M.mcp.add.cancel}
        </Button>
      </Row>
    </Stack>
  )
}
