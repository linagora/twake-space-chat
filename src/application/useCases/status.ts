import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Presence,
  type SaveStatusError
} from '@/application/ports/Presence'
import { type Result } from '@/domain/result'
import { normalizeStatus } from '@/domain/text'

import { tracked } from './tracked'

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

  return (text, input) => {
    const status = normalizeStatus(text)
    return tracked(
      analytics,
      { name: 'status_set', isCleared: status === null, input },
      () => presence.saveStatus(status),
      errorCode => ({ name: 'status_set_failed', errorCode })
    )
  }
}
