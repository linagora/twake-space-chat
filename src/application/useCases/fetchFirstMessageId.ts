import { type Timelines } from '@/application/ports/Timelines'

export type FetchFirstMessageId = (roomId: string) => Promise<string | null>

/**
 * « Jump to the beginning »: the first message of the room the user can see,
 * asked to the server in one request instead of paging the history back.
 */
export function makeFetchFirstMessageId(deps: {
  timelines: Pick<Timelines, 'fetchFirstMessageId'>
}): FetchFirstMessageId {
  const { timelines } = deps

  return roomId => timelines.fetchFirstMessageId(roomId)
}
