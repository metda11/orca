import { describe, expect, it } from 'vitest'
import {
  profileStartFailureText,
  type ProfileStartFailure,
  type ProfileStartFailureTexts
} from './profile-start-failure-text'

const GERMAN: ProfileStartFailureTexts = {
  refused: {
    no_workspace: 'Kein Arbeitsbereich.',
    unknown: 'Profil weg.',
    stale: 'Profil geändert.',
    host_unsupported: 'Nur hier.',
    account_unsupported: 'Konto noch nicht.'
  },
  runtime: {
    runtime_unavailable: 'Orca nicht erreichbar.',
    refused: 'Orca lehnt ab.',
    timeout: 'Zu langsam.',
    too_large: 'Zu groß.',
    failed: 'Fehlgeschlagen.'
  },
  preflightFailed: 'Prüfung nicht bestanden.',
  agentUnsupported: 'Nur Claude.',
  idInvalid: 'ID ungültig.',
  launchFailed: (detail) => `Fehlgeschlagen: ${detail}`,
  workspaceChanged: 'Anderer Arbeitsbereich.',
  inProgress: 'Startet schon.'
}

const fail = (code: string, message: string, extra: object = {}): ProfileStartFailure =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the test feeds codes as main and the worker send them, including one this build does not know.
  ({ ok: false, code, message, ...extra }) as ProfileStartFailure

describe('profileStartFailureText', () => {
  it('words every refusal main and the worker send from its code, not from their English message', () => {
    const cases: [ProfileStartFailure, string][] = [
      [fail('no_workspace', 'Open a workspace to start a profile in it.'), 'Kein Arbeitsbereich.'],
      [fail('unknown', 'The agent profile no longer exists.'), 'Profil weg.'],
      [fail('stale', 'The profile changed since the map was drawn.'), 'Profil geändert.'],
      [fail('host_unsupported', 'Agent profiles only start on this computer.'), 'Nur hier.'],
      [fail('account_unsupported', 'Agent profiles with a Claude account…'), 'Konto noch nicht.'],
      [fail('agent_unsupported', 'Agent profiles only apply to Claude.'), 'Nur Claude.'],
      [fail('id_invalid', 'The agent profile id is invalid.'), 'ID ungültig.'],
      [
        fail('preflight_failed', 'The agent profile failed its preflight check.'),
        'Prüfung nicht bestanden.'
      ],
      [fail('workspace_changed', 'Another workspace is focused now.'), 'Anderer Arbeitsbereich.'],
      [fail('start_in_progress', 'This profile is already starting.'), 'Startet schon.'],
      [
        fail('runtime_failed', 'Orca could not start the profile.', { error: { kind: 'timeout' } }),
        'Zu langsam.'
      ]
    ]
    for (const [answer, text] of cases) {
      expect(profileStartFailureText(answer, GERMAN)).toBe(text)
    }
  })

  it('words a preflight with findings the same way; the findings follow as their own lines', () => {
    const answer = fail('preflight_failed', 'Plugin a@m is not installed here.', {
      findings: [
        {
          code: 'plugin_missing',
          severity: 'error',
          subject: 'a@m',
          message: 'Plugin a@m is not installed here.'
        }
      ]
    })
    expect(profileStartFailureText(answer, GERMAN)).toBe('Prüfung nicht bestanden.')
  })

  it("frames a failed launch around main's detail, which Orca does not translate", () => {
    expect(profileStartFailureText(fail('launch_failed', 'spawn EACCES'), GERMAN)).toBe(
      'Fehlgeschlagen: spawn EACCES'
    )
    expect(profileStartFailureText(fail('launch_failed', ''), GERMAN)).toBe('Fehlgeschlagen.')
  })

  it("keeps main's own words for a code this build does not know", () => {
    expect(profileStartFailureText(fail('quota_exceeded', 'Too many starts.'), GERMAN)).toBe(
      'Too many starts.'
    )
    expect(profileStartFailureText(fail('quota_exceeded', ''), GERMAN)).toBe('Fehlgeschlagen.')
  })
})
