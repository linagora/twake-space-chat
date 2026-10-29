/**
 * The questions of the assistant the user closed on their card (D193): the id
 * the asker gave, with the time it expires. Kept in the account data so that
 * a card never floats again, on any device.
 */
export type DismissedQuestions = Readonly<Record<string, number>>

/** Few are open at once: the oldest go first when the list is full. */
const MAX_DISMISSED = 50

/** What the account data holds, whatever a client wrote there. */
export function readDismissedQuestions(content: unknown): DismissedQuestions {
  if (typeof content !== 'object' || content === null) return {}
  return Object.fromEntries(
    Object.entries(content).filter(
      ([, closesAt]) => typeof closesAt === 'number'
    )
  )
}

/** The list with `id` added; the expired ones are dropped, the list bounded. */
export function withDismissedQuestion(
  dismissed: DismissedQuestions,
  id: string,
  closesAt: number,
  now: number
): DismissedQuestions {
  const others = Object.entries(dismissed)
    .filter(([key, at]) => key !== id && at > now)
    .sort(([, a], [, b]) => b - a)
    .slice(0, MAX_DISMISSED - 1)
  return Object.fromEntries([...others, [id, closesAt]])
}
