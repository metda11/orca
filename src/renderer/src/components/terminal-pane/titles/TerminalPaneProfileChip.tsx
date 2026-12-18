import { useEffect, useLayoutEffect, useState } from 'react'
import { UserCog } from 'lucide-react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import {
  shouldShowProfileChip,
  type ProfilePaneBinding
} from '../../../../../shared/agent-profile/loadout/profile-pane-binding'

const PRE_HOOK_RETRY_MS = [1500, 6000]

/** Pane attribute that reserves the header row (terminal.css), so the chip never covers terminal row one. */
export const PROFILE_CHIP_PANE_ATTRIBUTE = 'data-has-profile-chip'

/** Profile each pane's agent was started with; main binds it at spawn, the pane only reads it. */
function useProfilePaneBinding(paneKey: string, liveSessionId: string | undefined) {
  const [binding, setBinding] = useState<ProfilePaneBinding | undefined>()
  useEffect(() => {
    let cancelled = false
    const load = (): void => {
      window.api.app
        .getAgentProfilePaneBindings()
        .then((bindings) => {
          if (!cancelled) {
            setBinding(bindings[paneKey])
          }
        })
        .catch(() => {
          if (!cancelled) {
            setBinding(undefined)
          }
        })
    }
    load()
    // Why the retries: the pane mounts before its spawn writes the run, and no hook event has fired yet.
    const timers = PRE_HOOK_RETRY_MS.map((delay) => setTimeout(load, delay))
    return () => {
      cancelled = true
      timers.forEach(clearTimeout)
    }
    // Why liveSessionId in the deps: the first hook event is when main pins the run to its session.
  }, [paneKey, liveSessionId])
  return binding
}

/** The chip itself; colours follow the terminal surface (pane-title tokens), not the app theme. */
export function TerminalPaneProfileChip({
  profileId,
  profileName
}: {
  profileId: string
  profileName: string
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('terminalPane.profileChip.label', 'Agent profile: {{value0}}', {
    value0: profileName
  })
  return (
    <span
      className="pointer-events-auto ml-1 flex min-w-0 shrink items-center gap-1 self-center truncate rounded-md border bg-(--orca-pane-title-bg) px-1.5 text-[11px] leading-4 font-medium text-(--orca-pane-title-input-fg)"
      style={{
        borderColor: 'color-mix(in srgb, var(--orca-pane-title-input-fg) 40%, transparent)'
      }}
      title={label}
      aria-label={label}
      data-pane-profile-id={profileId}
    >
      <UserCog className="size-3 shrink-0" />
      <span className="truncate">{profileName}</span>
    </span>
  )
}

/**
 * Resolves the pane's profile and hands its chip to the header. Mounted for every pane (not only
 * while the header shows), so the reserved header row stays when the tab group loses focus.
 */
export function TerminalPaneProfileScope({
  paneKey,
  container,
  children
}: {
  paneKey: string
  container: HTMLElement
  children: (profileChip: React.JSX.Element | null) => React.ReactNode
}): React.ReactNode {
  const status = useAppStoreKey('agentStatusByPaneKey', (byPaneKey) => byPaneKey.get(paneKey))
  const liveSessionId = status?.providerSession?.id
  const binding = useProfilePaneBinding(paneKey, liveSessionId)
  const show = shouldShowProfileChip(binding, liveSessionId)
  useLayoutEffect(() => {
    if (!show) {
      return
    }
    container.setAttribute(PROFILE_CHIP_PANE_ATTRIBUTE, '')
    return () => container.removeAttribute(PROFILE_CHIP_PANE_ATTRIBUTE)
  }, [container, show])
  return children(
    show ? (
      <TerminalPaneProfileChip profileId={binding.profileId} profileName={binding.profileName} />
    ) : null
  )
}
