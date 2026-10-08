/**
 * The reactions of the visitors of the public page of a room, who have no
 * account (D122): ToM counts them, by message and by emoji.
 */
export interface VisitorReactions {
  /** `{ [eventId]: { [emoji]: count } }`; empty when ToM has no answer. */
  fetch(
    roomId: string,
    eventIds: readonly string[]
  ): Promise<Record<string, Record<string, number>>>
}
