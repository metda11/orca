// Profile universe panel: the area map (role -> profile -> plugin, area = context weight), the
// profile card with Start, and the link into the editor. Every rule (grouping, sharing, layout,
// whether a start is allowed) is a pure function in src/shared/agent-profile/universe, bundled in
// by build.mjs; the worker only fetches data and starts.
import {
  Button,
  Callout,
  EmptyState,
  env,
  on,
  read,
  Row,
  Separator,
  Spinner,
  Stack,
  Text,
  type PanelContext
} from './orca-api'
import { layoutUniverse } from '../../../src/shared/agent-profile/universe/profile-universe-layout'
import type { UniverseView } from '../../../src/shared/agent-profile/universe/universe-view'
import { M } from './messages'
import { CentralWarnings, UniverseCard } from './universe-card'
import { UniverseLegend, UniverseMap, UniverseTable } from './universe-map'
import { U } from './universe-messages'
import {
  refreshUniverse,
  refreshUniverseUnlessBusy,
  resetForWorkspaceChange
} from './universe-actions'
import { selectedProfileId, universeLoad } from './universe-state'

const POLL_MS = 3000

/** Runs once before the first render. */
export function setup(ctx: PanelContext): void {
  void refreshUniverse()
  // Measurements arrive in the background: ask again only while one is running and the panel can be seen.
  const timer = setInterval(() => {
    const state = read(universeLoad)
    if (state.status === 'ready' && state.view.universe.polling && read(ctx.visible)) {
      refreshUniverseUnlessBusy()
    }
  }, POLL_MS)
  // Frames get no raw workspace id, so the branch and name stand for the workspace. The first event
  // is the current context, which the first read already used.
  let seen: string | undefined
  ctx.subscriptions.push(
    { dispose: () => clearInterval(timer) },
    on('workspace.changed', ({ context }) => {
      const workspace = context
        ? `${context.workspaceId ?? ''}|${context.branch}|${context.displayName}`
        : ''
      const moved = seen !== undefined && seen !== workspace
      seen = workspace
      if (moved) {
        resetForWorkspaceChange()
        void refreshUniverse()
      }
    })
  )
}

function WeightsBanner(props: { view: UniverseView }) {
  const { weights } = props.view
  if (weights.status === 'workspace') {
    return null
  }
  if (weights.status === 'account-only') {
    return (
      <Callout tone="neutral">
        {M.weight.accountOnly[weights.reason]} {M.weight.mcpJsonNote}
      </Callout>
    )
  }
  return (
    <Callout tone="warning" title={M.weight.unavailableTitle}>
      {M.weight.unavailable[weights.error.kind]} {U.weights.unavailable}
    </Callout>
  )
}

function Toolbar() {
  return (
    <Row justify="between" align="center">
      <Text weight="semibold">{U.title}</Text>
      <Button variant="ghost" size="sm" icon="refresh" onPress={() => void refreshUniverse()}>
        {U.refresh}
      </Button>
    </Row>
  )
}

function Universe(props: { view: UniverseView }) {
  const { view } = props
  const locale = env.locale
  const selected = read(selectedProfileId)
  const profile = view.universe.roles
    .flatMap((role) => role.profiles)
    .find((candidate) => candidate.id === selected)
  if (profile) {
    return <UniverseCard view={view} profile={profile} locale={locale} />
  }
  if (view.universe.roles.length === 0) {
    return (
      <Stack gap="md">
        <CentralWarnings warnings={view.warnings} />
        <EmptyState title={U.empty.title} description={U.empty.description} icon="layers" />
      </Stack>
    )
  }
  return (
    <Stack gap="md">
      <Toolbar />
      <CentralWarnings warnings={view.warnings} />
      <WeightsBanner view={view} />
      <UniverseMap
        layout={layoutUniverse(view.universe)}
        universe={view.universe}
        locale={locale}
      />
      <UniverseLegend />
      <Separator />
      <UniverseTable universe={view.universe} locale={locale} />
    </Stack>
  )
}

function methodMissing(state: { error: { kind: string; detail?: string } }): boolean {
  return state.error.kind === 'refused' && state.error.detail === 'method_not_found'
}

export default function Panel() {
  const state = read(universeLoad)
  if (state.status === 'loading') {
    return <Spinner label={U.loading} />
  }
  if (state.status === 'failed') {
    return (
      <Stack gap="sm">
        <Callout tone="danger" title={U.title}>
          {methodMissing(state) ? U.methodMissing : U.loadFailed[state.error.kind]}
        </Callout>
        <Button variant="outline" onPress={() => void refreshUniverse()}>
          {U.retry}
        </Button>
      </Stack>
    )
  }
  return <Universe view={state.view} />
}
