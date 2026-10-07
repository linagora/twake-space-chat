/** A poll (MSC3381, DECISION.md D54) as the timeline shows it. */
export interface Poll {
  question: string
  answers: readonly PollAnswer[]
  /** How many answers one may pick; the app sends 1. */
  maxSelections: number
  /** Results shown as votes come; otherwise only once the poll ended. */
  isDisclosed: boolean
  /** Epoch milliseconds; null while open. */
  endedAt: number | null
  /** Per answer id: the votes counted. */
  votes: Readonly<Record<string, number>>
  totalVotes: number
  /** The answer the user chose last; null when none. */
  ownAnswerId: string | null
  /** The user may send a response here (D54: who may post). */
  canVote: boolean
  /** The author, or someone who may delete the messages of others. */
  canEnd: boolean
}

export interface PollAnswer {
  id: string
  text: string
}

/** One response event of a person. */
export interface PollResponse {
  senderId: string
  answerIds: readonly string[]
  sentAt: number
}

export const MIN_POLL_ANSWERS = 2
export const MAX_POLL_ANSWERS = 20

/**
 * The votes of a poll: the last response of each person sent before the
 * end counts; one that names no known answer counts for nothing (spoiled,
 * MSC3381), past `maxSelections` the extra answers are dropped.
 */
export function tallyPoll(
  poll: Pick<Poll, 'answers' | 'maxSelections'>,
  responses: readonly PollResponse[],
  endedAt: number | null,
  userId: string
): Pick<Poll, 'votes' | 'totalVotes' | 'ownAnswerId'> {
  const known = new Set(poll.answers.map(answer => answer.id))
  const last = new Map<string, PollResponse>()
  for (const response of [...responses].sort((a, b) => a.sentAt - b.sentAt)) {
    if (endedAt !== null && response.sentAt > endedAt) continue
    last.set(response.senderId, response)
  }
  const votes: Record<string, number> = {}
  let totalVotes = 0
  let ownAnswerId: string | null = null
  for (const [senderId, response] of last) {
    const chosen = response.answerIds
      .filter(id => known.has(id))
      .slice(0, Math.max(1, poll.maxSelections))
    if (chosen.length === 0) continue
    totalVotes += 1
    for (const id of chosen) votes[id] = (votes[id] ?? 0) + 1
    if (senderId === userId) ownAnswerId = chosen[0] ?? null
  }
  return { votes, totalVotes, ownAnswerId }
}

/** The question and the answers of a new poll, trimmed; null when not valid. */
export function readNewPoll(
  question: string,
  answers: readonly string[]
): { question: string; answers: string[] } | null {
  const trimmed = answers.map(answer => answer.trim()).filter(Boolean)
  return question.trim() === '' ||
    trimmed.length < MIN_POLL_ANSWERS ||
    trimmed.length > MAX_POLL_ANSWERS
    ? null
    : { question: question.trim(), answers: trimmed }
}
