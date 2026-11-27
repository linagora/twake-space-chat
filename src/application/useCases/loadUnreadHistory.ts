import { type FetchOlderMessagesError } from '@/application/ports/ChatRepository'
import { type Timelines } from '@/application/ports/Timelines'
import { type Result } from '@/domain/result'

export type LoadUnreadHistory = (
  roomId: string
) => Promise<Result<FetchOlderMessagesError>>

/**
 * A room opens: its history is read back to where the user stopped, so that
 * a mention received while away is counted and reached. No analytics event:
 * the user asks for nothing.
 */
export function makeLoadUnreadHistory(deps: {
  timelines: Pick<Timelines, 'saveUnreadHistory'>
}): LoadUnreadHistory {
  const { timelines } = deps

  return roomId => timelines.saveUnreadHistory(roomId)
}
