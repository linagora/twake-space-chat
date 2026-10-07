import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Presence,
  type SaveStatusError
} from '@/application/ports/Presence'
import { type Result } from '@/domain/result'

/** A status longer than this is cut: one line under a name. */
export const MAX_STATUS_LENGTH = 100

export type FetchStatus = (userId: string) => Promise<string | null>

/** The status of a person, fetched where they are shown (D54). */
export function makeFetchStatus(deps: { presence: Presence }): FetchStatus {
  return userId => deps.presence.fetchStatus(userId)
}

export type SetStatus = (
  text: string | null,
  input: InputMethod
) => Promise<Result<SaveStatusError>>

/** The user sets their status; blank or null clears it. Never tracks the text. */
export function makeSetStatus(deps: {
  presence: Presence
  analytics: Analytics
}): SetStatus {
  const { presence, analytics } = deps

  return async (text, input) => {
    const trimmed = (text ?? '').trim().slice(0, MAX_STATUS_LENGTH)
    const status = trimmed === '' ? null : trimmed
    analytics.track({ name: 'status_set', isCleared: status === null, input })
    const result = await presence.saveStatus(status)
    if (!result.ok) {
      analytics.track({ name: 'status_set_failed', errorCode: result.error })
    }
    return result
  }
}
