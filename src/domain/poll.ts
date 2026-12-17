export interface Poll {
  question: string
  answers: readonly PollAnswer[]
  maxSelections: number
  isDisclosed: boolean
  isAnonymous: boolean
  endedAt: number | null
  votes: Readonly<Record<string, number>>
  voters: Readonly<Record<string, readonly string[]>>
  totalVotes: number
  ownAnswerIds: readonly string[]
  canVote: boolean
  canEnd: boolean
  canEdit: boolean
}

export interface PollAnswer {
  id: string
  text: string
}

export interface PollResponse {
  senderId: string
  answerIds: readonly string[]
  sentAt: number
}

export const MIN_POLL_ANSWERS = 2
export const MAX_POLL_ANSWERS = 20
export const MAX_POLL_TEXT_LENGTH = 150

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
