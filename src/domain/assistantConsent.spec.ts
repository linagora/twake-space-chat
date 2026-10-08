import {
  assistantConsentStatus,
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
