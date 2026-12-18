import { type Timelines } from '@/application/ports/Timelines'

export type FetchFirstMessageId = (roomId: string) => Promise<string | null>

export function makeFetchFirstMessageId(deps: {
  timelines: Pick<Timelines, 'fetchFirstMessageId'>
}): FetchFirstMessageId {
  const { timelines } = deps

  return roomId => timelines.fetchFirstMessageId(roomId)
}
