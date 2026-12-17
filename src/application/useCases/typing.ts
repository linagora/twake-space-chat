import { type Timelines } from '@/application/ports/Timelines'

import { renamePeople, type ContactNames } from './contactNames'

export const TYPING_TIMEOUT_MS = 6000
export const TYPING_RESEND_MS = 4000

export type FetchTypingNames = (roomId: string) => Promise<readonly string[]>

export function makeFetchTypingNames(deps: {
  timelines: Pick<Timelines, 'fetchTypingPeople'>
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

export type NotifyTyping = (roomId: string, isTyping: boolean) => void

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
