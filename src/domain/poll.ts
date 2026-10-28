/** A poll (MSC3381, DECISION.md D54) as the timeline shows it. */
export interface Poll {
  question: string
  answers: readonly PollAnswer[]
  /** How many answers one may pick: 1, or all of them (« multiple »). */
  maxSelections: number
  /** Results shown as votes come; otherwise only once the poll ended. */
  isDisclosed: boolean
  /**
   * Twake Chat shows who voted for what unless the author asked otherwise
   * (`POLL_ANONYMOUS_KEY`). Matrix hides nothing: the members' apps
   * still receive the sender of each vote.
   */
  isAnonymous: boolean
  /** Epoch milliseconds; null while open. */
  endedAt: number | null
  /** Per answer id: the votes counted. */
  votes: Readonly<Record<string, number>>
  /** Per answer id: who voted for it, in the order they voted. */
  voters: Readonly<Record<string, readonly string[]>>
  totalVotes: number
  /** The answers the user chose last; empty when none. */
  ownAnswerIds: readonly string[]
  /** The user may send a response here (D54: who may post). */
  canVote: boolean
  /** Its author alone, while it is open. */
  canEnd: boolean
  /** Its author, while it is open and nobody voted. */
  canEdit: boolean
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
/** Characters of the question and of each answer (D344). */
export const MAX_POLL_TEXT_LENGTH = 150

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
): Pick<Poll, 'votes' | 'voters' | 'totalVotes' | 'ownAnswerIds'> {
  const known = new Set(poll.answers.map(answer => answer.id))
  const last = new Map<string, PollResponse>()
  for (const response of [...responses].sort((a, b) => a.sentAt - b.sentAt)) {
    if (endedAt !== null && response.sentAt > endedAt) continue
    last.set(response.senderId, response)
  }
  const votes: Record<string, number> = {}
  const voters: Record<string, string[]> = {}
  let totalVotes = 0
  let ownAnswerIds: readonly string[] = []
  for (const [senderId, response] of last) {
    const chosen = response.answerIds
      .filter(id => known.has(id))
      .slice(0, Math.max(1, poll.maxSelections))
    if (chosen.length === 0) continue
    totalVotes += 1
    for (const id of chosen) {
      votes[id] = (votes[id] ?? 0) + 1
      ;(voters[id] ??= []).push(senderId)
    }
    if (senderId === userId) ownAnswerIds = chosen
  }
  return { votes, voters, totalVotes, ownAnswerIds }
}

/**
 * The answers to send when the user presses one: that one alone when one
 * may pick one; otherwise pressed again it is taken off, else added, the
 * oldest dropped past `maxSelections`. Null: nothing changes.
 */
export function pressAnswer(
  poll: Pick<Poll, 'maxSelections' | 'ownAnswerIds'>,
  answerId: string
): readonly string[] | null {
  const own = poll.ownAnswerIds
  if (poll.maxSelections <= 1) return own.includes(answerId) ? null : [answerId]
  return own.includes(answerId)
    ? own.filter(id => id !== answerId)
    : [...own, answerId].slice(-poll.maxSelections)
}

/**
 * The question and the answers of a new poll, trimmed; null when not valid:
 * no question, fewer than two answers or more than 20, or a text longer
 * than `MAX_POLL_TEXT_LENGTH`.
 */
export function readNewPoll(
  question: string,
  answers: readonly string[]
): { question: string; answers: string[] } | null {
  const trimmed = answers.map(answer => answer.trim()).filter(Boolean)
  return question.trim() === '' ||
    trimmed.length < MIN_POLL_ANSWERS ||
    trimmed.length > MAX_POLL_ANSWERS ||
    [question.trim(), ...trimmed].some(
      text => text.length > MAX_POLL_TEXT_LENGTH
    )
    ? null
    : { question: question.trim(), answers: trimmed }
}
