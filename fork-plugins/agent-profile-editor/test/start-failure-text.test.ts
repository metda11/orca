import { afterEach, describe, expect, it } from 'vitest'
import type { ProfileStartFailure } from '../../../src/shared/agent-profile/universe/profile-start-failure-text'
import { startFailureText } from '../src/solar-catalogs'

// What main and the worker send today, with their English words (#104).
const MAIN_REFUSALS: ProfileStartFailure[] = [
  { ok: false, code: 'no_workspace', message: 'Open a workspace to start a profile in it.' },
  { ok: false, code: 'unknown', message: 'The agent profile no longer exists.' },
  {
    ok: false,
    code: 'stale',
    message: 'The profile changed since the map was drawn. Review it and start again.'
  },
  {
    ok: false,
    code: 'host_unsupported',
    message:
      'Agent profiles only start on this computer, not on a remote host, WSL or the web client.'
  },
  {
    ok: false,
    code: 'account_unsupported',
    message: 'Agent profiles with a Claude account cannot start yet.'
  },
  { ok: false, code: 'agent_unsupported', message: 'Agent profiles only apply to Claude.' },
  { ok: false, code: 'id_invalid', message: 'The agent profile id is invalid.' },
  {
    ok: false,
    code: 'preflight_failed',
    message: 'The agent profile failed its preflight check.'
  },
  { ok: false, code: 'launch_failed', message: 'spawn EACCES' },
  {
    ok: false,
    code: 'workspace_changed',
    message: 'Another workspace is focused now. The map is redrawn for it; start again.'
  },
  { ok: false, code: 'start_in_progress', message: 'This profile is already starting.' },
  {
    ok: false,
    code: 'runtime_failed',
    message: 'Orca could not start the profile.',
    error: { kind: 'runtime_unavailable' }
  }
]

const frame = globalThis as { orca?: { locale: string } }

function textsIn(locale: string): string[] {
  frame.orca = { locale }
  return MAIN_REFUSALS.map(startFailureText)
}

afterEach(() => {
  delete frame.orca
})

describe('a refused start from the map', () => {
  it('reads German in a German UI, for every code main and the worker send', () => {
    expect(textsIn('de-DE')).toEqual([
      'Öffne einen Arbeitsbereich, um ein Profil darin zu starten.',
      'Das Profil gibt es nicht mehr.',
      'Das Profil wurde geändert, seit die Karte gezeichnet wurde. Die Karte wird neu geladen.',
      'Profile starten nur auf diesem Computer, nicht auf einem entfernten Host, in WSL oder im Web-Client.',
      'Ein mit einem Claude-Konto verknüpftes Profil kann noch nicht starten.',
      'Profile gelten nur für Claude.',
      'Die Profil-ID ist ungültig.',
      'Das Profil hat die Prüfung auf diesem Computer nicht bestanden.',
      'Der Start ist fehlgeschlagen: spawn EACCES',
      'Inzwischen ist ein anderer Arbeitsbereich im Fokus. Die Karte wird für ihn neu gezeichnet; danach erneut starten.',
      'Dieses Profil wird bereits gestartet.',
      'Orca war nicht erreichbar.'
    ])
  })

  it('reads English in an English UI', () => {
    expect(textsIn('en-US')).toEqual([
      'Open a workspace to start a profile in it.',
      'The profile no longer exists.',
      'The profile changed since the map was drawn. The map is refreshed.',
      'Profiles only start on this computer, not on a remote host, WSL or the web client.',
      'A profile linked to a Claude account cannot start yet.',
      'Profiles only apply to Claude.',
      'The profile id is invalid.',
      'The profile failed its check on this computer.',
      'The start failed: spawn EACCES',
      'Another workspace is focused now. The map is redrawn for it; start again.',
      'This profile is already starting.',
      'Orca could not be reached.'
    ])
  })
})
