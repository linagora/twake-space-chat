import { type Timelines } from '@/application/ports/Timelines'

import { renamePeople, type ContactNames } from './contactNames'

/** How long the server shows the user as typing after one notice. */
export const TYPING_TIMEOUT_MS = 6000
/** One notice per this delay while the user keeps typing. */
export const TYPING_RESEND_MS = 4000

export type FetchTypingNames = (roomId: string) => Promise<readonly string[]>

export function makeFetchTypingNames(deps: {
  timelines: Pick<Timelines, 'fetchTypingPeople'>
  /** What the user calls their contacts (D302); none when absent. */
  contactNames?: () => Promise<ContactNames>
}): FetchTypingNames {
  const { timelines, contactNames } = deps
  return async roomId => {
    const [people, names] = await Promise.all([
      timelines.fetchTypingPeople(roomId),
      contactNames?.() ?? new Map<string, string>()
    ])
    return renamePeople(people, names).map(({ name }) => name)
  }
}

/**
 * Called on each key stroke (true) and when the user sends or empties the
 * composer (false). Not tracked: typing is not an action of the product.
 */
export type NotifyTyping = (roomId: string, isTyping: boolean) => void

/**
 * A notice at the first stroke, then at most one per `TYPING_RESEND_MS`
 * while the user types; « stopped » only after a « typing ».
 */
export function makeNotifyTyping(deps: {
  timelines: Pick<Timelines, 'saveTyping'>
  now: () => number
}): NotifyTyping {
  const { timelines, now } = deps
  const lastSentAt = new Map<string, number>()

  return (roomId, isTyping) => {
    const last = lastSentAt.get(roomId)
    if (isTyping) {
      if (last !== undefined && now() - last < TYPING_RESEND_MS) return
      lastSentAt.set(roomId, now())
    } else {
      if (last === undefined) return
      lastSentAt.delete(roomId)
    }
    void timelines.saveTyping(roomId, isTyping, TYPING_TIMEOUT_MS)
  }
}
