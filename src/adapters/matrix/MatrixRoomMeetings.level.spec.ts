import { EventType, MatrixEvent, type MatrixClient } from 'matrix-js-sdk'

import { MEETING_KEY } from '@/domain/extensions'

import { MatrixMessageSender } from './MatrixMessageSender'
import { MatrixRoomMeetings } from './MatrixRoomMeetings'
import { makeRoom, ME, ROOM_ID } from './testing'

/*
 * Some homeservers (matrix.linagora.com) rewrite the power levels of every
 * `createRoom`: state_default 100, admins 80, members of a direct message 10,
 * and the override of `events` dropped. `app.twake.chat.meeting` then needs
 * 100: an Admin cannot associate a meeting, and in a direct message nobody can.
 * Chat opens that state itself: to the moderators of a group room (50), to
 * every member of a direct message (their `users_default`). Only where the
 * type is not named, where it asks more than that, and where the user may
 * change the power levels; never another field, never twice. Best effort.
 */

type Levels = Record<string, unknown>

/** What ng stores for a group room: the creator at 100, the admins at 80. */
const NG_GROUP: Levels = {
  users: { [ME]: 100, '@admin:twake.app': 80 },
  users_default: 0,
  events_default: 0,
  state_default: 100,
  ban: 100,
  kick: 100,
  redact: 50,
  invite: 0,
  events: { 'm.room.power_levels': 100, 'm.room.name': 100 }
}

/** What ng stores for a direct message: everyone at 10. */
const NG_DIRECT: Levels = {
  users: { [ME]: 10, '@bob:twake.app': 10 },
  users_default: 10,
  events_default: 0,
  state_default: 100,
  events: { 'm.room.power_levels': 10 }
}

async function setup(
  levels: Levels,
  { isDirect = false, failing = false } = {}
): Promise<{
  meetings: MatrixRoomMeetings
  client: MatrixClient
  levelsSent: () => Levels[]
}> {
  const room = makeRoom()
  const client = room.client
  jest.spyOn(client, 'getRoom').mockReturnValue(room)
  jest.spyOn(client, 'getUserId').mockReturnValue(ME)
  const event = (type: string, content: Levels): MatrixEvent =>
    new MatrixEvent({
      event_id: `$${type}${String(Math.random())}`,
      room_id: ROOM_ID,
      sender: ME,
      type,
      state_key: '',
      origin_server_ts: 1,
      content
    })
  await room.addLiveEvents(
    [
      event(EventType.RoomCreate, { creator: ME }),
      new MatrixEvent({
        event_id: '$me',
        room_id: ROOM_ID,
        sender: ME,
        type: EventType.RoomMember,
        state_key: ME,
        origin_server_ts: 1,
        content: { membership: 'join' }
      }),
      event(EventType.RoomPowerLevels, levels)
    ],
    { addToState: true }
  )
  // The server copy, as `keepMembersFromPosting` reads it
  jest.spyOn(client, 'getStateEvent').mockResolvedValue(levels)
  jest.spyOn(client, 'getAccountData').mockImplementation(type =>
    type === EventType.Direct && isDirect
      ? new MatrixEvent({
          type: EventType.Direct,
          content: { '@bob:twake.app': [ROOM_ID] }
        })
      : undefined
  )
  const send = jest
    .spyOn(client, 'sendStateEvent')
    .mockImplementation(async (_room, type, content) => {
      if (failing) throw new Error('M_FORBIDDEN')
      if (type === EventType.RoomPowerLevels) {
        // The sync brings it back into the state of the room
        await room.addLiveEvents(
          [event(EventType.RoomPowerLevels, content as Levels)],
          { addToState: true }
        )
      }
      return { event_id: '$sent' }
    })
  return {
    meetings: new MatrixRoomMeetings(
      client,
      new MatrixMessageSender(client, () => undefined),
      () => undefined
    ),
    client,
    levelsSent: () =>
      send.mock.calls
        .filter(([, type]) => type === EventType.RoomPowerLevels)
        .map(([, , content]) => content as Levels)
  }
}

afterEach(() => jest.restoreAllMocks())

describe('opening meetings to the people who work in the room', () => {
  it('lets the moderators of a group room associate meetings, keeping every other level', async () => {
    const { meetings, levelsSent } = await setup(NG_GROUP)

    await meetings.saveMeetingLevel(ROOM_ID)

    expect(levelsSent()).toEqual([
      {
        ...NG_GROUP,
        events: { ...(NG_GROUP.events as Levels), [MEETING_KEY]: 50 }
      }
    ])
  })

  it('lets an Admin (80) of such a room associate a meeting once it is done', async () => {
    const { meetings } = await setup({
      ...NG_GROUP,
      users: { [ME]: 80, '@owner:twake.app': 100 },
      events: { 'm.room.power_levels': 80 }
    })
    expect((await meetings.fetchRoomMeetings(ROOM_ID)).canChange).toBe(false)

    await meetings.saveMeetingLevel(ROOM_ID)

    expect((await meetings.fetchRoomMeetings(ROOM_ID)).canChange).toBe(true)
  })

  it('lets every member of a direct message associate meetings, at their level', async () => {
    const { meetings, levelsSent } = await setup(NG_DIRECT, { isDirect: true })
    expect((await meetings.fetchRoomMeetings(ROOM_ID)).canChange).toBe(false)

    await meetings.saveMeetingLevel(ROOM_ID)

    expect(levelsSent()).toEqual([
      { ...NG_DIRECT, events: { 'm.room.power_levels': 10, [MEETING_KEY]: 10 } }
    ])
    expect((await meetings.fetchRoomMeetings(ROOM_ID)).canChange).toBe(true)
  })

  it('sends nothing when the room already names the level of meetings', async () => {
    const { meetings, levelsSent } = await setup({
      ...NG_GROUP,
      events: { [MEETING_KEY]: 100 }
    })

    await meetings.saveMeetingLevel(ROOM_ID)

    expect(levelsSent()).toEqual([])
  })

  it('sends nothing where meetings already need no more than the target (plain Synapse, state_default 50)', async () => {
    const { meetings, levelsSent } = await setup({
      ...NG_GROUP,
      state_default: 50,
      events: {}
    })

    await meetings.saveMeetingLevel(ROOM_ID)

    expect(levelsSent()).toEqual([])
  })

  it('sends nothing when the user may not change the power levels', async () => {
    const { meetings, levelsSent } = await setup({
      ...NG_GROUP,
      users: { [ME]: 80 },
      events: {}
    })

    await meetings.saveMeetingLevel(ROOM_ID)

    expect(levelsSent()).toEqual([])
  })

  it('does not fail when the server refuses the change', async () => {
    const { meetings } = await setup(NG_GROUP, { failing: true })

    await expect(meetings.saveMeetingLevel(ROOM_ID)).resolves.not.toThrow()
  })

  it('does nothing twice: the second opening of the room sends nothing', async () => {
    const { meetings, levelsSent } = await setup(NG_GROUP)

    await meetings.saveMeetingLevel(ROOM_ID)
    await meetings.saveMeetingLevel(ROOM_ID)

    expect(levelsSent()).toHaveLength(1)
  })
})
