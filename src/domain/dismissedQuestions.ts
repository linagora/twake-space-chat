export type DismissedQuestions = Readonly<Record<string, number>>

const MAX_DISMISSED = 50

export function readDismissedQuestions(content: unknown): DismissedQuestions {
  if (typeof content !== 'object' || content === null) return {}
  return Object.fromEntries(
    Object.entries(content).filter(
      ([, closesAt]) => typeof closesAt === 'number'
    )
  )
}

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
