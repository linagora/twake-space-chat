import { EventTimeline, type Room } from 'matrix-js-sdk'

import { isRecord } from '@/domain/json'

/**
 * A resolved thread (DECISION.md D56): a state event of the room whose state
 * key is the id of the thread root. Element does not know the type and
 * ignores it.
 */
export const THREAD_RESOLVED = 'app.twake.chat.thread_resolved'

/** The content of one state event: resolved when `resolved` is true. */
function isResolvedContent(content: unknown): boolean {
  return isRecord(content) && content.resolved === true
}

/** The threads of the room marked resolved. */
export function readResolvedThreadIds(room: Room): ReadonlySet<string> {
  const events =
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.getStateEvents(THREAD_RESOLVED) ?? []
  return new Set(
    events
      .filter(event => isResolvedContent(event.getContent()))
      .map(event => event.getStateKey() ?? '')
  )
}
