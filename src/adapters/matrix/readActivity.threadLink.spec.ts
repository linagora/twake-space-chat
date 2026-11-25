import {
  EventType,
  KnownMembership,
  MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { readActivity } from './readActivity'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

// A mention, or a reaction on a message of the user, whose message is a reply
// in a thread: the Activity row opens that thread at the message
// (`?thread=<root>&event=<id>`), so the row knows the root of its thread. In
// the main timeline it opens the message alone, and knows no thread.

const ALICE = '@alice:twake.app'

const mentioning = (
  eventId: string,
  threadRootId?: string,
  ts = 10
): MatrixEvent => {
  const event = makeEvent(eventId, ALICE, 'hey Me', threadRootId, ts)
  event.getContent()['m.mentions'] = { user_ids: [ME] }
  return event
}

const reactionOn = (eventId: string, ts = 20): MatrixEvent =>
  new MatrixEvent({
    event_id: `$like-${eventId}`,
    room_id: ROOM_ID,
    sender: ALICE,
    type: EventType.Reaction,
    origin_server_ts: ts,
    content: {
      'm.relates_to': { rel_type: 'm.annotation', event_id: eventId, key: '👍' }
    }
  })

/** A room whose thread `$root` (of Alice) holds these replies, after the main messages. */
async function activityOf({
  main = [],
  replies = []
}: {
  main?: MatrixEvent[]
  replies?: MatrixEvent[]
}): Promise<ReturnType<typeof readActivity>> {
  const room: Room = makeRoom()
  const root = makeEvent('$root', ALICE, 'question', undefined, 1)
  await room.addLiveEvents([root, ...main], { addToState: false })
  room.createThread('$root', root, [], false).addEvents(replies, false)
  jest.spyOn(room, 'getMyMembership').mockReturnValue(KnownMembership.Join)
  const client = room.client
  jest.spyOn(client, 'getRooms').mockReturnValue([room])
  return readActivity(client, () => new Map())
}

describe('readActivity, the thread of a mention or a reaction', () => {
  it('a mention in a thread reply knows the root of its thread', async () => {
    const { mentions } = await activityOf({
      replies: [mentioning('$reply', '$root')]
    })

    expect(mentions).toHaveLength(1)
    expect(mentions[0]).toMatchObject({
      roomId: ROOM_ID,
      threadId: '$root',
      message: { id: '$reply' }
    })
  })

  it('a mention in the main timeline knows no thread', async () => {
    const { mentions } = await activityOf({ main: [mentioning('$main')] })

    expect(mentions).toHaveLength(1)
    expect(mentions[0]?.message.id).toBe('$main')
    expect(mentions[0]).not.toHaveProperty('threadId')
  })

  it('a reaction on an own thread reply knows the root of its thread', async () => {
    const mine = makeEvent('$mine', ME, 'my answer', '$root', 10)
    const { reactions } = await activityOf({
      replies: [mine, reactionOn('$mine')]
    })

    expect(reactions).toHaveLength(1)
    expect(reactions[0]).toMatchObject({
      key: '👍',
      threadId: '$root',
      message: { id: '$mine' }
    })
  })

  it('a reaction on an own main message knows no thread', async () => {
    const mine = makeEvent('$mine', ME, 'my message', undefined, 10)
    const { reactions } = await activityOf({
      main: [mine, reactionOn('$mine')]
    })

    expect(reactions).toHaveLength(1)
    expect(reactions[0]?.message.id).toBe('$mine')
    expect(reactions[0]).not.toHaveProperty('threadId')
  })
})
