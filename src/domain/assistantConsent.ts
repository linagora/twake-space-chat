/**
 * A member asks to bring their assistant into an encrypted direct
 * conversation; the other member accepts or refuses (DECISION.md D132). The
 * assistant comes in only once every other member accepted after the
 * request: the harness applies the same rule before it stays.
 */

/** `app.twake.chat.assistant_request`, keyed by who asks. */
export interface AssistantRequest {
  assistantId: string
  /** Who asked: the owner of the assistant. */
  requesterId: string
  /** When the server received it, in milliseconds. */
  at: number
}

/** `app.twake.chat.assistant_consent`, keyed by who answers. */
export interface AssistantAnswer {
  assistantId: string
  userId: string
  accepted: boolean
  at: number
}

export interface AssistantConsent {
  requests: readonly AssistantRequest[]
  answers: readonly AssistantAnswer[]
}

export type AssistantConsentStatus =
  | { kind: 'none' }
  | { kind: 'pending'; request: AssistantRequest; waitingFor: string[] }
  | { kind: 'accepted'; request: AssistantRequest }
  | { kind: 'refused'; request: AssistantRequest; by: string }

/**
 * Where the request for this assistant stands. Only an answer of another
 * member, given after the request, counts: an older one answered an older
 * request, and the requester cannot answer for the others.
 */
export function assistantConsentStatus(
  consent: AssistantConsent,
  assistantId: string,
  memberIds: readonly string[]
): AssistantConsentStatus {
  const request = consent.requests.find(r => r.assistantId === assistantId)
  if (!request) return { kind: 'none' }
  const others = memberIds.filter(
    id => id !== request.requesterId && id !== assistantId
  )
  const answerOf = (userId: string): AssistantAnswer | undefined =>
    consent.answers.find(
      a =>
        a.assistantId === assistantId &&
        a.userId === userId &&
        a.at > request.at
    )
  const refusal = others.find(id => answerOf(id)?.accepted === false)
  if (refusal) return { kind: 'refused', request, by: refusal }
  const waitingFor = others.filter(id => answerOf(id)?.accepted !== true)
  if (others.length === 0 || waitingFor.length > 0) {
    return { kind: 'pending', request, waitingFor }
  }
  return { kind: 'accepted', request }
}

/** The requests made by others that wait for this user's answer. */
export function requestsWaitingFor(
  consent: AssistantConsent,
  userId: string,
  memberIds: readonly string[]
): AssistantRequest[] {
  return consent.requests.filter(request => {
    const status = assistantConsentStatus(
      consent,
      request.assistantId,
      memberIds
    )
    return status.kind === 'pending' && status.waitingFor.includes(userId)
  })
}

/**
 * The members whose yes counts: no bot nor any assistant someone asked to
 * bring in, which ask no one's yes and give none (D142).
 */
export function peopleOf(
  members: readonly { userId: string; isBot: boolean }[],
  consent: AssistantConsent
): string[] {
  const assistants = new Set(consent.requests.map(r => r.assistantId))
  return members
    .filter(member => !member.isBot && !assistants.has(member.userId))
    .map(member => member.userId)
}

/** The request whose assistant is at work here: joined, not only invited. */
export function presentRequest(
  consent: AssistantConsent,
  members: readonly { userId: string; isInvited: boolean }[]
): AssistantRequest | undefined {
  return consent.requests.find(request =>
    members.some(
      member => member.userId === request.assistantId && !member.isInvited
    )
  )
}

/**
 * The owner of a group or channel in the clear brings their assistant
 * straight in (D27, D367): from the header and from the info. In a direct
 * conversation or an encrypted room they ask the others first (D128, D132,
 * D203). Once it is a member, no entry.
 */
export function canInviteAssistant(room: {
  isOwner: boolean
  isEncrypted: boolean
  isDirect: boolean
  hasAssistant: boolean
}): boolean {
  return (
    room.isOwner && !room.isEncrypted && !room.isDirect && !room.hasAssistant
  )
}
