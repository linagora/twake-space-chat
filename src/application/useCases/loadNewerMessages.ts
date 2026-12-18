import { type FetchOlderMessagesError } from '@/application/ports/ChatRepository'
import { type Timelines } from '@/application/ports/Timelines'
import { type Result } from '@/domain/result'

export type LoadNewerMessages = (
  roomId: string,
  anchorEventId: string
) => Promise<Result<FetchOlderMessagesError>>

export function makeLoadNewerMessages(deps: {
  timelines: Pick<Timelines, 'saveNewerMessages'>
}): LoadNewerMessages {
  const { timelines } = deps

  return (roomId, anchorEventId) =>
    timelines.saveNewerMessages(roomId, anchorEventId)
}
