export interface AssistantRequest {
  assistantId: string
  requesterId: string
  at: number
}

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

export function peopleOf(
  members: readonly { userId: string; isBot: boolean }[],
  consent: AssistantConsent
): string[] {
  const assistants = new Set(consent.requests.map(r => r.assistantId))
  return members
    .filter(member => !member.isBot && !assistants.has(member.userId))
    .map(member => member.userId)
}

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
