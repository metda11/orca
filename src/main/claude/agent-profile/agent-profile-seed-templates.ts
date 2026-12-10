// Fork: profile templates from a folder in the user data directory, next to the bundled ones (#184).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ClaudeAgentProfile } from '../../../shared/agent-profile/agent-profile-types'
import { DEFAULT_AGENT_PROFILES } from '../../../shared/agent-profile/default-agent-profiles'
import { parseCentralAgentProfile } from './central-agent-profile-folder'

export const AGENT_PROFILE_SEED_DIR_NAME = 'agent-profile-seeds'

const MAX_SEED_FILES = 50
const MAX_SEED_FILE_BYTES = 256 * 1024

let seedDir: string | null = null

/** Main registers `<userData>/agent-profile-seeds` once; a process that never does only has the bundled templates. */
export function setAgentProfileSeedDir(dir: string | null): void {
  seedDir = dir
}

export function agentProfileSeedDirIn(userDataDir: string): string {
  return join(userDataDir, AGENT_PROFILE_SEED_DIR_NAME)
}

/**
 * Templates found in the seed folder. Unlike the central folder this is read synchronously: the
 * callers are the seeding and catalog functions, whose default argument is evaluated per call.
 * A file that is unreadable or fails the central-profile shape check is skipped, never half-applied.
 */
export function readSeedAgentProfiles(dir: string | null = seedDir): ClaudeAgentProfile[] {
  if (!dir) {
    return []
  }
  let names: string[]
  try {
    names = readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith('.json'))
      .sort()
      .slice(0, MAX_SEED_FILES)
  } catch {
    return []
  }
  const seen = new Set<string>()
  const profiles: ClaudeAgentProfile[] = []
  for (const name of names) {
    try {
      const path = join(dir, name)
      if (statSync(path).size > MAX_SEED_FILE_BYTES) {
        continue
      }
      const profile = parseCentralAgentProfile(JSON.parse(readFileSync(path, 'utf8')))
      if (profile && !seen.has(profile.id)) {
        seen.add(profile.id)
        profiles.push(profile)
      }
    } catch {
      // Why: one broken seed file must not hide the others or break the catalog.
    }
  }
  return profiles
}

/** Bundled templates first; a seed file with a bundled id never replaces it. */
export function currentAgentProfileTemplates(): readonly ClaudeAgentProfile[] {
  const bundled = new Set(DEFAULT_AGENT_PROFILES.map((profile) => profile.id))
  return [
    ...DEFAULT_AGENT_PROFILES,
    ...readSeedAgentProfiles().filter((profile) => !bundled.has(profile.id))
  ]
}
