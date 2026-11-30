import { useMemo } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentProfileCatalogEntry } from '../../../../shared/agent-profile/agent-profile-catalog'
import { groupAgentProfileEntries } from '../../../../shared/agent-profile/agent-profile-display'
import { formatWeightTokens } from '../automations/authoring/automation-profile-weight'

/** What a row says about its weight; the measurement never gates anything, so every case is displayable. */
export type AgentProfileRowWeight =
  | { kind: 'unknown' }
  | { kind: 'unavailable' }
  | { kind: 'tokens'; tokens: number; atLeast: boolean }

type AgentProfileStartListProps = {
  entries: readonly AgentProfileCatalogEntry[]
  /** Null is "no profile". */
  selectedId: string | null
  weightOf: (id: string | null) => AgentProfileRowWeight
  /** Why a profile cannot start, by id; absent when it can. */
  refusalOf: (entry: AgentProfileCatalogEntry) => string | null
  onSelect: (id: string | null) => void
}

function RowWeight({
  weight,
  name
}: {
  weight: AgentProfileRowWeight
  name: string
}): React.JSX.Element {
  const t = useTranslate()
  if (weight.kind !== 'tokens') {
    return (
      <span className="text-2xs text-muted-foreground tabular-nums">
        {weight.kind === 'unavailable' ? '–' : '…'}
      </span>
    )
  }
  const tokens = formatWeightTokens(weight.tokens)
  const label = weight.atLeast
    ? t('agentProfile.startPicker.rowWeightAtLeast', 'at least {{tokens}} tokens', { tokens })
    : t('agentProfile.startPicker.rowWeight', '~{{tokens}} tokens', { tokens })
  return (
    <span className="text-2xs text-muted-foreground tabular-nums" aria-label={`${name}: ${label}`}>
      {weight.atLeast ? `≥ ${tokens}` : `~${tokens}`}
    </span>
  )
}

function Row({
  id,
  name,
  badge,
  weight,
  selected,
  disabledReason,
  onSelect
}: {
  id: string | null
  name: string
  badge?: string
  weight: AgentProfileRowWeight
  selected: boolean
  disabledReason?: string | null
  onSelect: (id: string | null) => void
}): React.JSX.Element {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      role="radio"
      aria-checked={selected}
      data-current={selected ? 'true' : undefined}
      data-profile-row={id ?? ''}
      title={disabledReason ?? undefined}
      disabled={Boolean(disabledReason)}
      tabIndex={selected ? 0 : -1}
      className={cn(
        'h-auto w-full justify-start gap-2 px-2 py-1.5 text-left text-[13px] font-normal hover:bg-accent',
        selected && 'bg-accent'
      )}
      onClick={() => onSelect(id)}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate">{name}</span>
            {badge ? (
              <Badge variant="outline" className="h-4 px-1.5 py-0 text-3xs font-normal">
                {badge}
              </Badge>
            ) : null}
          </span>
          <RowWeight weight={weight} name={name} />
        </span>
        {disabledReason ? (
          <span className="text-2xs whitespace-normal text-muted-foreground">{disabledReason}</span>
        ) : null}
      </span>
    </Button>
  )
}

function moveSelection(
  event: React.KeyboardEvent<HTMLDivElement>,
  ids: readonly (string | null)[],
  selectedId: string | null,
  onSelect: (id: string | null) => void
): void {
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (step === 0 || ids.length === 0) {
    return
  }
  event.preventDefault()
  const next = ids[(ids.indexOf(selectedId) + step + ids.length) % ids.length]
  if (next === undefined) {
    return
  }
  onSelect(next)
  const target = event.currentTarget.querySelector<HTMLElement>(
    `[data-profile-row="${next ?? ''}"]`
  )
  target?.focus()
}

/** The picker's narrow list: "No profile" first, then the profiles by role, each with its weight. */
export function AgentProfileStartList({
  entries,
  selectedId,
  weightOf,
  refusalOf,
  onSelect
}: AgentProfileStartListProps): React.JSX.Element {
  const t = useTranslate()
  const groups = useMemo(() => groupAgentProfileEntries(entries), [entries])
  const refusals = useMemo(
    () => new Map(entries.map((entry) => [entry.profile.id, refusalOf(entry)])),
    [entries, refusalOf]
  )
  const origins = {
    central: t('agentProfile.startPicker.originCentral', 'Central'),
    default: t('agentProfile.startPicker.originDefault', 'Default'),
    local: t('agentProfile.startPicker.originLocal', 'Local')
  }
  const showHeadings = !(groups.length === 1 && groups[0]?.label === null)
  const selectableIds = [
    null,
    ...entries.filter((entry) => !refusals.get(entry.profile.id)).map((entry) => entry.profile.id)
  ]
  return (
    <div
      role="radiogroup"
      className="flex flex-col gap-0.5"
      onKeyDown={(event) => moveSelection(event, selectableIds, selectedId, onSelect)}
    >
      <Row
        id={null}
        name={t('agentProfile.startPicker.noProfile', 'No profile')}
        weight={weightOf(null)}
        selected={selectedId === null}
        onSelect={onSelect}
      />
      {groups.map((group) => (
        <div key={group.key} className="flex flex-col gap-0.5">
          {showHeadings ? (
            <p className="px-2 pt-2 text-2xs font-medium text-muted-foreground">
              {group.label ?? t('agentProfile.startPicker.ungrouped', 'No group')}
            </p>
          ) : null}
          {group.entries.map((entry) => (
            <Row
              key={entry.profile.id}
              id={entry.profile.id}
              name={entry.profile.name}
              badge={origins[entry.origin]}
              weight={weightOf(entry.profile.id)}
              selected={selectedId === entry.profile.id}
              disabledReason={refusals.get(entry.profile.id) ?? null}
              onSelect={onSelect}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
