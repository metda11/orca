import type { ProfileHost } from './profile-host'

/** In the order they are checked: the first one that applies is the one reported. */
export type ProfileStartRefusal =
  | 'no_workspace'
  | 'unknown'
  | 'stale'
  | 'host_unsupported'
  | 'account_unsupported'

export type ProfileStartDecision = { kind: 'start' } | { kind: 'refuse'; code: ProfileStartRefusal }

/**
 * Whether a profile may start from the map. The weight never enters here (a pending or failed
 * measurement must not block a start); the files-and-plugins preflight stays with the spawn.
 */
export function decideProfileStart(args: {
  entry: { accountLinked: boolean } | null
  /** Digest of the profile the person saw when they pressed Start. */
  expectedDigest: string
  /** Digest of the stored profile now; null when the profile no longer exists. */
  currentDigest: string | null
  host: ProfileHost
}): ProfileStartDecision {
  const refuse = (code: ProfileStartRefusal): ProfileStartDecision => ({ kind: 'refuse', code })
  if (args.host === 'none') {
    return refuse('no_workspace')
  }
  if (args.entry === null || args.currentDigest === null) {
    return refuse('unknown')
  }
  if (args.currentDigest !== args.expectedDigest) {
    return refuse('stale')
  }
  if (args.host !== 'local') {
    return refuse('host_unsupported')
  }
  if (args.entry.accountLinked) {
    return refuse('account_unsupported')
  }
  return { kind: 'start' }
}
