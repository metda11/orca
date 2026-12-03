import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel, DialogError, DialogWarning } from '@/components/ui/dialog-parts'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { rememberEffectiveAgentProfiles } from '@/lib/agent-session/launch/profile/effective-agent-profiles'
import { resolveAgentProfileLaunchRequest } from '@/lib/agent-session/launch/profile/agent-profile-launch-request'
import { agentProfileRefusalText } from '@/lib/agent-session/launch/profile/agent-profile-refusal-text'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import type { AgentProfileCatalogEntry } from '../../../../shared/agent-profile/agent-profile-catalog'
import { describeAgentProfile } from '../../../../shared/agent-profile/agent-profile-card'
import { agentProfileStartState } from '../../../../shared/agent-profile/agent-profile-start-rule'
import { agentProfilePreflightText } from '../../../../shared/agent-profile/agent-profile-preflight-text'
import type { ClaudeAgentProfile } from '../../../../shared/agent-profile/agent-profile-types'
import { useClaudePluginWeights } from '../automations/authoring/use-profile-context-weight'
import { AgentProfileCard } from './AgentProfileCard'
import { AgentProfileStartList, type AgentProfileRowWeight } from './AgentProfileStartList'
import { openProfileEditorPanel, useProfileEditorPanelTab } from './open-profile-editor-panel'
import {
  closeAgentProfileStartPicker,
  type AgentProfileStartRequest
} from './profile-start-picker-request'
import { useAgentProfilePreflight } from './use-agent-profile-preflight'
import { agentProfilePreflightTexts } from './agent-profile-preflight-texts'
import { useAskOnQuickStart, writeAskOnQuickStart } from './profile-quick-start-opt-out'

type CatalogState =
  | { status: 'loading' | 'failed' }
  | { status: 'ready'; entries: AgentProfileCatalogEntry[] }

// Stands for "no profile" in the weight read: it names no plugin and no server, so it weighs a plain start.
const NO_PROFILE: ClaudeAgentProfile = { id: '__no-profile__', name: '' }

/** Asks which profile a Claude terminal starts with; the weight and the preflight inform it but never hold it up for long. */
export function AgentProfileStartPicker({
  request
}: {
  request: AgentProfileStartRequest
}): React.JSX.Element {
  const t = useTranslate()
  const [catalog, setCatalog] = useState<CatalogState>({ status: 'loading' })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const editorPanel = useProfileEditorPanelTab()
  const startRef = useRef<HTMLButtonElement>(null)
  const startedRef = useRef(false)
  const startingRef = useRef(false)
  const askOnQuickStart = useAskOnQuickStart()

  useEffect(() => {
    let cancelled = false
    void window.api.app
      .getAgentProfileCatalog()
      .then((next) => {
        if (!cancelled) {
          rememberEffectiveAgentProfiles(next)
          setCatalog({ status: 'ready', entries: next.entries })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCatalog({ status: 'failed' })
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const entries = useMemo(() => (catalog.status === 'ready' ? catalog.entries : []), [catalog])
  const profiles = useMemo(() => [NO_PROFILE, ...entries.map((entry) => entry.profile)], [entries])
  const weights = useClaudePluginWeights(profiles, { cwd: request.cwd })
  const selectedEntry = entries.find((entry) => entry.profile.id === selectedId) ?? null
  const preflight = useAgentProfilePreflight(selectedId, request.cwd)

  const refusalOf = useCallback(
    (entry: AgentProfileCatalogEntry): string | null => {
      const resolved = resolveAgentProfileLaunchRequest({
        agent: 'claude',
        profileId: entry.profile.id,
        profiles: entries.map((candidate) => candidate.profile),
        hostIsLocal: true
      })
      return resolved.ok ? null : agentProfileRefusalText(resolved.code, t)
    },
    [entries, t]
  )
  const refusal = selectedEntry ? refusalOf(selectedEntry) : null

  const weightOf = (id: string | null): AgentProfileRowWeight => {
    const profile = id === null ? NO_PROFILE : entries.find((e) => e.profile.id === id)?.profile
    const weight = profile ? weights.weightOf(profile) : null
    if (!weight) {
      return weights.unavailable ? { kind: 'unavailable' } : { kind: 'unknown' }
    }
    return {
      kind: 'tokens',
      tokens: weight.measured.tokens + weight.estimated.tokens,
      atLeast: weight.pending.length > 0
    }
  }

  const { reading } = weights
  const card = describeAgentProfile(
    selectedEntry,
    reading ? { inventory: reading.inventory, measurements: reading.measurements } : null
  )

  const state = agentProfileStartState({
    selectedId,
    catalogStatus: catalog.status,
    preflight,
    refusal,
    elapsedMs: preflight?.elapsedMs ?? 0
  })

  const start = async (): Promise<void> => {
    if (!state.canStart || startingRef.current) {
      return
    }
    startingRef.current = true
    const started = await request.start(selectedId)
    startingRef.current = false
    if (!started) {
      return
    }
    startedRef.current = true
    closeAgentProfileStartPicker()
    if (request.focusesItself) {
      return
    }
    // The launch queued its focus for a menu that is already closed, so the new terminal is focused here.
    const tabId = useAppStore.getState().activeTabId
    if (tabId) {
      focusTerminalTabSurface(tabId)
    }
  }

  // Jumping to the editor ends this start; starting from there is a separate step.
  const openEditor = async (): Promise<void> => {
    if (selectedId) {
      // Named before the panel opens, so a freshly opened editor finds it on its first look.
      await window.api.app.offerProfileEditorTarget(selectedId).catch(() => false)
    }
    if (await openProfileEditorPanel()) {
      closeAgentProfileStartPicker()
    }
  }

  const check = preflight?.check
  const findingTexts = agentProfilePreflightTexts(t)
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : closeAgentProfileStartPicker())}>
      <DialogContent
        size="review"
        className="h-[min(34rem,calc(100dvh-3rem))] sm:max-w-[760px]"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          startRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          if (startedRef.current) {
            event.preventDefault()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('agentProfile.startPicker.title', 'Start Claude')}</DialogTitle>
          <DialogDescription>
            {t('agentProfile.startPicker.description', 'Choose a profile for this terminal.')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 gap-4">
          <div className="scrollbar-sleek w-[230px] shrink-0 overflow-y-auto">
            <AgentProfileStartList
              entries={entries}
              selectedId={selectedId}
              weightOf={weightOf}
              refusalOf={refusalOf}
              onSelect={setSelectedId}
            />
            {catalog.status === 'loading' ? (
              <p className="px-2 pt-2 text-xs text-muted-foreground">
                {t('agentProfile.startPicker.loading', 'Loading profiles…')}
              </p>
            ) : null}
            {catalog.status === 'failed' ? (
              <p className="px-2 pt-2 text-xs text-muted-foreground">
                {t(
                  'agentProfile.startPicker.loadFailed',
                  'Profiles could not be loaded. You can still start without a profile.'
                )}
              </p>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2 border-l border-border pl-4">
            <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
              <AgentProfileCard model={card} weightUnavailable={weights.unavailable} />
            </div>
            {state.reason === 'refused' && refusal ? <DialogError>{refusal}</DialogError> : null}
            {preflight?.status === 'checking' ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                {t('agentProfile.startPicker.checking', 'Checking profile…')}
              </p>
            ) : null}
            {preflight?.status === 'unchecked' ? (
              <p className="text-xs text-muted-foreground">
                {t(
                  'agentProfile.startPicker.checkUnavailable',
                  'The check could not run here. Orca checks again when Claude starts.'
                )}
              </p>
            ) : null}
            {check?.errors.map((finding) => (
              <DialogError key={`${finding.code}:${finding.subject}`}>
                {agentProfilePreflightText(finding, findingTexts)}
              </DialogError>
            ))}
            {check?.warnings.length ? (
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('agentProfile.startPicker.warnings', 'Worth knowing')}
                </p>
                {check.warnings.map((finding) => (
                  <DialogWarning key={`${finding.code}:${finding.subject}`}>
                    {agentProfilePreflightText(finding, findingTexts)}
                  </DialogWarning>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <DialogFooter>
          {editorPanel.tabKey ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mr-auto"
              onClick={() => void openEditor()}
            >
              {t('agentProfile.startPicker.editProfiles', 'Edit profiles')}
            </Button>
          ) : editorPanel.loaded ? (
            <p className="mr-auto self-center text-xs text-muted-foreground">
              {t(
                'agentProfile.startPicker.editorMissing',
                'Load the Agent Profile Editor plugin (Settings → Plugins) to edit profiles.'
              )}
            </p>
          ) : null}
          <label className="flex items-center gap-1.5 self-center text-xs text-muted-foreground">
            <Checkbox
              checked={askOnQuickStart}
              onCheckedChange={(checked) => writeAskOnQuickStart(checked === true)}
            />
            {t(
              'agentProfile.startPicker.askOnQuickStart',
              'Also ask for shortcut and floating-button starts'
            )}
          </label>
          <DialogCancel />
          <Button
            ref={startRef}
            type="button"
            size="sm"
            disabled={!state.canStart}
            onClick={() => void start()}
          >
            {t('agentProfile.startPicker.start', 'Start')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
