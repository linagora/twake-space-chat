import {
  assistantConsentStatus,
  canInviteAssistant,
  peopleOf,
  presentRequest,
  requestsWaitingFor,
  type AssistantConsent
} from './assistantConsent'

const ALICE = '@alice:x'
const BOB = '@bob:x'
const BOT = '@bot_alice:x'
const MEMBERS = [ALICE, BOB]
const request = { assistantId: BOT, requesterId: ALICE, at: 100 }

function status(consent: AssistantConsent): string {
  return assistantConsentStatus(consent, BOT, MEMBERS).kind
}

describe('assistantConsentStatus', () => {
  it('waits for the other member, then follows their answer', () => {
    expect(status({ requests: [], answers: [] })).toBe('none')
    expect(status({ requests: [request], answers: [] })).toBe('pending')
    const answer = { assistantId: BOT, userId: BOB, at: 200 }
    expect(
      status({ requests: [request], answers: [{ ...answer, accepted: true }] })
    ).toBe('accepted')
    expect(
      status({ requests: [request], answers: [{ ...answer, accepted: false }] })
    ).toBe('refused')
  })

  it('counts no answer older than the request, nor one of the requester', () => {
    expect(
      status({
        requests: [request],
        answers: [{ assistantId: BOT, userId: BOB, accepted: true, at: 50 }]
      })
    ).toBe('pending')
    expect(
      status({
        requests: [request],
        answers: [{ assistantId: BOT, userId: ALICE, accepted: true, at: 200 }]
      })
    ).toBe('pending')
  })

  it('shows the other member what waits for them, not the requester', () => {
    const consent = { requests: [request], answers: [] }
    expect(requestsWaitingFor(consent, BOB, MEMBERS)).toEqual([request])
    expect(requestsWaitingFor(consent, ALICE, MEMBERS)).toEqual([])
  })
})

describe('peopleOf', () => {
  it('leaves out the bots and the assistants someone asked for', () => {
    const members = [
      { userId: ALICE, isBot: false },
      { userId: BOB, isBot: false },
      { userId: BOT, isBot: false },
      { userId: '@hermes_x:x', isBot: true }
    ]
    expect(peopleOf(members, { requests: [request], answers: [] })).toEqual([
      ALICE,
      BOB
    ])
  })
})

describe('presentRequest', () => {
  it('finds the request whose assistant joined, not one only invited', () => {
    const consent = { requests: [request], answers: [] }
    const member = { userId: BOT, isInvited: false }
    expect(presentRequest(consent, [member])).toEqual(request)
    expect(
      presentRequest(consent, [{ ...member, isInvited: true }])
    ).toBeUndefined()
    expect(
      presentRequest({ requests: [], answers: [] }, [member])
    ).toBeUndefined()
  })
})

describe('canInviteAssistant', () => {
  const group = {
    isOwner: true,
    isEncrypted: false,
    isDirect: false,
    hasAssistant: false
  }

  it('lets the owner of a group in the clear invite it', () => {
    expect(canInviteAssistant(group)).toBe(true)
  })

  it('asks first elsewhere, and never twice', () => {
    expect(canInviteAssistant({ ...group, isOwner: false })).toBe(false)
    expect(canInviteAssistant({ ...group, isEncrypted: true })).toBe(false)
    expect(canInviteAssistant({ ...group, isDirect: true })).toBe(false)
    expect(canInviteAssistant({ ...group, hasAssistant: true })).toBe(false)
  })
})
