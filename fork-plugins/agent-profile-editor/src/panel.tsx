// Agent profile editor panel. The rules (what may be edited, the switch rows, the weight bar, the
// tip) are the pure functions in src/shared/agent-profile/editor, bundled in by build.mjs.
import {
  Button,
  Callout,
  EmptyState,
  env,
  on,
  plugin,
  read,
  Separator,
  Spinner,
  Stack,
  type PanelContext
} from './orca-api'
import { unusedPluginTips } from '../../../src/shared/agent-profile/editor/agent-profile-unused-tips'
import { profileEditorSwitchRows } from '../../../src/shared/agent-profile/editor/agent-profile-switch-rows'
import { profileWeightBar } from '../../../src/shared/agent-profile/editor/agent-profile-weight-bar'
import {
  refusalCause,
  type EditorFailure
} from '../../../src/shared/agent-profile/editor/editor-failure'
import { M } from './messages'
import {
  applyEditorTarget,
  ensureUsage,
  refreshSnapshot,
  refreshWeights,
  requestSwitch,
  weightsArePending
} from './panel-actions'
import { DraftNotices, idErrorOf, ProfileFields, ProfileHeader } from './panel-profile-header'
import { SaveSection } from './panel-save'
import {
  entryOf,
  isDraftDirty,
  loadState,
  saveState,
  staleMcpCopiesOf,
  storedDraft,
  usageState,
  weightReadingOf,
  workspaceCwdOf
} from './panel-state'
import { McpSwitches, PluginSwitches } from './panel-switches'
import { WeightSection } from './panel-weight'

const WEIGHT_POLL_MS = 3000

/** Runs once before the first render. */
export function setup(ctx: PanelContext): void {
  void refreshSnapshot().then(() => Promise.all([ensureUsage(), applyEditorTarget()]))
  const timer = setInterval(() => {
    if (weightsArePending()) {
      void refreshWeights()
    }
  }, WEIGHT_POLL_MS)
  // Frames get no raw workspace id, so the branch and name stand for the workspace.
  let seen: string | undefined
  ctx.subscriptions.push(
    { dispose: () => clearInterval(timer) },
    // The universe panel's "Open in editor" and the start picker's "Edit profiles" name the profile to show.
    plugin.on('editor.focusProfile', () => void applyEditorTarget()),
    // Another workspace means another folder to weigh against. The first event is the current
    // context, which the snapshot above already used; terminal changes do not move the folder.
    on('workspace.changed', ({ context }) => {
      const workspace = context
        ? `${context.workspaceId ?? ''}|${context.branch}|${context.displayName}`
        : ''
      const moved = seen !== undefined && seen !== workspace
      seen = workspace
      if (moved) {
        void refreshSnapshot()
      }
    })
  )
}

function Editor() {
  const state = read(loadState)
  const stored = read(storedDraft)
  if (state.status !== 'ready') {
    return null
  }
  if (!stored) {
    return (
      <EmptyState title={M.noProfiles} description={M.noProfilesHint} icon="agent">
        <Button onPress={() => requestSwitch({ kind: 'new' })}>{M.newProfile}</Button>
      </EmptyState>
    )
  }
  const locale = env.locale
  const entry = entryOf(state.catalog.entries, stored.mode === 'update' ? stored.baseId : null)
  const editability = entry?.editability ?? { kind: 'editable' as const }
  const editable = editability.kind === 'editable'
  const { reading, known } = weightReadingOf(state)
  const staleSources = staleMcpCopiesOf(state, stored.baseId)
  const workspaceCwd = workspaceCwdOf(state)
  const rows = profileEditorSwitchRows(
    stored.draft,
    reading,
    workspaceCwd,
    Object.keys(staleSources)
  )
  const bar = state.weights.status === 'ready' ? profileWeightBar(stored.draft, reading) : null
  const usage = read(usageState)
  const tips =
    usage !== null && usage !== 'loading' && usage.status === 'ready'
      ? unusedPluginTips(
          { runs: usage.runs },
          {
            profileIds: [stored.draft.id, ...(stored.baseId ? [stored.baseId] : [])],
            pluginIds: reading.inventory.plugins.map((plugin) => plugin.id),
            syncedIds: reading.inventory.plugins
              .filter((plugin) => plugin.scope === 'synced')
              .map((plugin) => plugin.id)
          }
        )
      : {}
  const usageNote =
    usage !== null && usage !== 'loading' && usage.status === 'unavailable'
      ? M.usageUnavailable
      : null
  return (
    <Stack gap="md">
      <ProfileHeader entries={state.catalog.entries} stored={stored} editability={editability} />
      <DraftNotices />
      <ProfileFields stored={stored} editable={editable} />
      <Separator />
      <WeightSection weights={state.weights} bar={bar} locale={locale} />
      <Separator />
      <PluginSwitches
        rows={rows}
        stored={stored}
        editable={editable}
        inventoryKnown={known}
        tips={tips}
        locale={locale}
      />
      <Separator />
      <McpSwitches
        rows={rows}
        stored={stored}
        editable={editable}
        weightsKnown={known}
        locale={locale}
        staleSources={staleSources}
        workspace={{ cwd: workspaceCwd, name: state.workspaceName }}
      />
      <Separator />
      {editable ? (
        <SaveSection
          stored={stored}
          save={read(saveState)}
          dirty={isDraftDirty(stored)}
          idError={idErrorOf(stored, state.catalog.takenIds)}
          usageNote={usageNote}
        />
      ) : null}
    </Stack>
  )
}

function loadFailedText(error: EditorFailure): string {
  const cause = refusalCause(error)
  return cause ? M.loadRefused[cause] : M.loadFailed[error.kind]
}

export default function Panel() {
  const state = read(loadState)
  if (state.status === 'loading') {
    return <Spinner label={M.loading} />
  }
  if (state.status === 'failed') {
    return (
      <Stack gap="sm">
        <Callout tone="danger" title={M.title}>
          {loadFailedText(state.error)}
        </Callout>
        <Button variant="outline" onPress={() => void refreshSnapshot()}>
          {M.retry}
        </Button>
      </Stack>
    )
  }
  return <Editor />
}
