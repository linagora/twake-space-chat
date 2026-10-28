import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Presence,
  type PresenceState,
  type SaveStatusError
} from '@/application/ports/Presence'
import { type Result } from '@/domain/result'
import { normalizeStatus, type StatusPreset } from '@/domain/text'

import { tracked } from './tracked'

export type FetchStatus = (userId: string) => Promise<string | null>

/** The status of a person, fetched where they are shown (D54). */
export function makeFetchStatus(deps: { presence: Presence }): FetchStatus {
  return userId => deps.presence.fetchStatus(userId)
}

export type FetchPresence = (userId: string) => Promise<PresenceState | null>

/** Online or last seen, where a profile is shown; null when hidden. */
export function makeFetchPresence(deps: { presence: Presence }): FetchPresence {
  return userId => deps.presence.fetchPresence(userId)
}

export type SetStatus = (
  text: string | null,
  input: InputMethod,
  preset?: StatusPreset
) => Promise<Result<SaveStatusError>>

/** The user sets their status; blank or null clears it. Never tracks the text. */
export function makeSetStatus(deps: {
  presence: Presence
  analytics: Analytics
}): SetStatus {
  const { presence, analytics } = deps

  return (text, input, preset) => {
    const status = normalizeStatus(text)
    return tracked(
      analytics,
      { name: 'status_set', isCleared: status === null, input, preset },
      () => presence.saveStatus(status, preset),
      errorCode => ({ name: 'status_set_failed', errorCode })
    )
  }
}

export type SetPreset = (
  preset: StatusPreset,
  input: InputMethod
) => Promise<Result<SaveStatusError>>

/** The user picks a preset alone (the « Do not disturb » switch, Dxxx). */
export function makeSetPreset(deps: {
  presence: Presence
  analytics: Analytics
}): SetPreset {
  const { presence, analytics } = deps
  return (preset, input) =>
    tracked(
      analytics,
      { name: 'status_preset_set', preset, input },
      () => presence.savePreset(preset),
      errorCode => ({ name: 'status_set_failed', errorCode })
    )
}
