import { createClient, EventTimeline, MatrixEvent, Room } from 'matrix-js-sdk'

import {
  ASSISTANT_CONSENT_TYPE,
  mergeAssistantAnswer,
  readAssistantConsent
} from './assistantConsent'

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const BOB = '@bob:twake.app'
const BOT_ALICE = '@bot_alice:twake.app'
const BOT_BOB = '@bot_bob:twake.app'
const ROOM_ID = '!room:twake.app'

const consentEvent = (
  sender: string,
  content: Record<string, unknown>,
  ts = 100
): MatrixEvent =>
  new MatrixEvent({
    type: ASSISTANT_CONSENT_TYPE,
    state_key: sender,
    sender,
    event_id: `$c-${sender}-${String(ts)}`,
    room_id: ROOM_ID,
    origin_server_ts: ts,
    content
  })

const makeRoom = (events: MatrixEvent[]): Room => {
  const room = new Room(
    ROOM_ID,
    createClient({ baseUrl: 'https://matrix.twake.app', userId: ME }),
    ME
  )
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents(events)
  return room
}

describe('mergeAssistantAnswer', () => {
  it('keeps the answers already given when one more arrives', () => {
    const first = mergeAssistantAnswer(undefined, BOT_ALICE, true, 200)
    const second = mergeAssistantAnswer(first, BOT_BOB, true, 300)

    expect(second.answers).toEqual({
      [BOT_ALICE]: { accepted: true, ts: 200 },
      [BOT_BOB]: { accepted: true, ts: 300 }
    })
    // The older clients still read the answer just given
    expect(second).toMatchObject({
      assistant_id: BOT_BOB,
      accepted: true,
      ts: 300
    })
  })

  it('reads back an answer of an older client before merging into it', () => {
    const merged = mergeAssistantAnswer(
      { assistant_id: BOT_ALICE, accepted: true, ts: 200 },
      BOT_BOB,
      false,
      300
    )

    expect(merged.answers).toEqual({
      [BOT_ALICE]: { accepted: true, ts: 200 },
      [BOT_BOB]: { accepted: false, ts: 300 }
    })
  })

  it('replaces the answer already given for the same assistant', () => {
    const first = mergeAssistantAnswer(undefined, BOT_ALICE, true, 200)
    const changed = mergeAssistantAnswer(first, BOT_ALICE, false, 300)

    expect(changed.answers).toEqual({
      [BOT_ALICE]: { accepted: false, ts: 300 }
    })
  })
})

describe('readAssistantConsent', () => {
  it('reads one answer per assistant from the answers map', () => {
    const room = makeRoom([
      consentEvent(BOB, {
        answers: {
          [BOT_ALICE]: { accepted: true, ts: 200 },
          [BOT_BOB]: { accepted: false, ts: 210 }
        }
      })
    ])

    expect(readAssistantConsent(room).answers).toEqual(
      expect.arrayContaining([
        { assistantId: BOT_ALICE, userId: BOB, accepted: true, at: 200 },
        { assistantId: BOT_BOB, userId: BOB, accepted: false, at: 210 }
      ])
    )
  })

  it('reads the older content as the single answer it is, at the server time', () => {
    const room = makeRoom([
      consentEvent(
        BOB,
        { assistant_id: BOT_ALICE, accepted: true, ts: 200 },
        100
      )
    ])

    expect(readAssistantConsent(room).answers).toEqual([
      { assistantId: BOT_ALICE, userId: BOB, accepted: true, at: 100 }
    ])
  })

  it('ignores a consent keyed by another sender', () => {
    const event = consentEvent(BOB, { assistant_id: BOT_ALICE, accepted: true })
    // The homeserver rejects a state key that is not the sender, but a crafted
    // room could hold one: it is not an answer of BOB
    const forged = new MatrixEvent({
      type: ASSISTANT_CONSENT_TYPE,
      state_key: ALICE,
      sender: BOB,
      event_id: '$forged',
      room_id: ROOM_ID,
      origin_server_ts: 100,
      content: { assistant_id: BOT_ALICE, accepted: true }
    })
    const room = makeRoom([event, forged])

    expect(readAssistantConsent(room).answers).toEqual([
      { assistantId: BOT_ALICE, userId: BOB, accepted: true, at: 100 }
    ])
  })

  it('ignores a content that is neither form', () => {
    const room = makeRoom([
      consentEvent(BOB, { answers: 'yes' }),
      consentEvent(ALICE, { accepted: true })
    ])

    expect(readAssistantConsent(room).answers).toEqual([])
  })
})
