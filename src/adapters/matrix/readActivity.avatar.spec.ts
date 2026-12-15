import {
  EventTimeline,
  EventType,
  KnownMembership,
  MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { readActivity } from './readActivity'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

// A reaction on a message of the user shows the picture of the person who reacted.

const ALICE = '@alice:twake.app'

async function reactionFrom(avatar?: string): Promise<unknown> {
  const room: Room = makeRoom()
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      new MatrixEvent({
        type: EventType.RoomMember,
        state_key: ALICE,
        sender: ALICE,
        event_id: '$join',
        room_id: ROOM_ID,
        content: { membership: 'join', ...(avatar && { avatar_url: avatar }) }
      })
    ])
  await room.addLiveEvents(
    [
      makeEvent('$mine', ME, 'my message', undefined, 10),
      new MatrixEvent({
        event_id: '$like',
        room_id: ROOM_ID,
        sender: ALICE,
        type: EventType.Reaction,
        origin_server_ts: 20,
        content: {
          'm.relates_to': {
            rel_type: 'm.annotation',
            event_id: '$mine',
            key: '👍'
          }
        }
      })
    ],
    { addToState: false }
  )
  jest.spyOn(room, 'getMyMembership').mockReturnValue(KnownMembership.Join)
  const client = room.client
  jest.spyOn(client, 'getRooms').mockReturnValue([room])
  return readActivity(client, () => new Map()).reactions[0]
}

describe('readActivity, the picture of who reacted', () => {
  it('gives the picture of the person who reacted', async () => {
    expect(await reactionFrom('mxc://twake.app/alice')).toMatchObject({
      key: '👍',
      senderAvatarUrl: 'mxc://twake.app/alice'
    })
  })

  it('gives none when the person has no picture', async () => {
    const reaction = (await reactionFrom()) as {
      key: string
      senderAvatarUrl?: string | null
    }
    expect(reaction.key).toBe('👍')
    expect(reaction.senderAvatarUrl ?? null).toBeNull()
  })
})
