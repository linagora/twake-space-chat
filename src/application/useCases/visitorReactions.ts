import { type VisitorReactions } from '@/application/ports/VisitorReactions'

export type FetchVisitorReactions = (
  roomId: string,
  eventIds: readonly string[]
) => Promise<Record<string, Record<string, number>>>

/** The reactions of the visitors of a public page (D122); none without ToM. */
export function makeFetchVisitorReactions(deps: {
  visitorReactions?: VisitorReactions
}): FetchVisitorReactions {
  const { visitorReactions } = deps
  return (roomId, eventIds) =>
    visitorReactions
      ? visitorReactions.fetch(roomId, eventIds)
      : Promise.resolve({})
}
