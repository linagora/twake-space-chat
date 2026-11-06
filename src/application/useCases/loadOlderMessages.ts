import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type FetchOlderMessagesError } from '@/application/ports/ChatRepository'
import { type Timelines } from '@/application/ports/Timelines'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type LoadOlderMessages = (
  roomId: string,
  input: InputMethod,
  anchorEventId?: string
) => Promise<Result<FetchOlderMessagesError>>

/** The user scrolls up (or asks) for the history above the first message,
 * of the view around a message far back when one is given. */
export function makeLoadOlderMessages(deps: {
  timelines: Pick<Timelines, 'saveOlderMessages'>
  analytics: Analytics
}): LoadOlderMessages {
  const { timelines, analytics } = deps

  return (roomId, input, anchorEventId) =>
    tracked(
      analytics,
      { name: 'older_messages_requested', roomId, input },
      () => timelines.saveOlderMessages(roomId, anchorEventId),
      errorCode => ({ name: 'older_messages_failed', roomId, errorCode }),
      () => ({ name: 'older_messages_loaded', roomId })
    )
}
