import { type FetchOlderMessagesError } from '@/application/ports/ChatRepository'
import { type Timelines } from '@/application/ports/Timelines'
import { type Result } from '@/domain/result'

export type LoadNewerMessages = (
  roomId: string,
  anchorEventId: string
) => Promise<Result<FetchOlderMessagesError>>

/**
 * The user scrolls down the view around a message far back: the page below
 * its last message comes, until the latest messages.
 */
export function makeLoadNewerMessages(deps: {
  timelines: Pick<Timelines, 'saveNewerMessages'>
}): LoadNewerMessages {
  const { timelines } = deps

  return (roomId, anchorEventId) =>
    timelines.saveNewerMessages(roomId, anchorEventId)
}
