import {
  createClient,
  EventTimeline,
  MatrixEvent,
  Room,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'
import { SlidingSyncSdk } from 'matrix-js-sdk/lib/sliding-sync-sdk'

import {
  buildCommandContent,
  isBotMember,
  nameRoomsAfterPeople,
  parseSyntax,
  peopleOfRoom,
  peopleRoomName,
  readRoomBotCommands
} from './botCommands'

const ME = '@me:twake.app'
const BOT = '@rh:twake.app'
const ROOM_ID = '!room:twake.app'
const OTHER_ROOM_ID = '!other:twake.app'

const commandsEvent = (
  stateKey: string,
  type = 'org.matrix.msc4332.commands'
): MatrixEvent =>
  new MatrixEvent({
    type,
    state_key: stateKey,
    sender: stateKey,
    event_id: `$cmd-${stateKey}`,
    room_id: ROOM_ID,
    content: {
      commands: [
        {
          syntax: 'help',
          description: { 'm.text': [{ body: 'What I can do' }] }
        },
        {
          syntax: 'leave {days} {reason...}',
          description: { 'm.text': [{ body: 'Ask for days off' }] },
          arguments: [{ name: 'days' }, { name: 'reason', variadic: true }]
        },
        { syntax: '' }
      ]
    }
  })

const joined = (userId: string): MatrixEvent =>
  new MatrixEvent({
    type: 'm.room.member',
    state_key: userId,
    sender: userId,
    event_id: `$m-${userId}`,
    room_id: ROOM_ID,
    content: { membership: 'join' }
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

describe('parseSyntax', () => {
  it('reads the name and the arguments of a syntax', () => {
    expect(parseSyntax('leave {days} {reason...}')).toEqual({
      name: 'leave',
      argumentNames: ['days', 'reason'],
      isLastArgumentVariadic: true
    })
  })
})

describe('readRoomBotCommands', () => {
  it('lists the commands of the bots joined to the room, not of a bot gone', () => {
    const room = makeRoom([
      joined(BOT),
      commandsEvent(BOT),
      commandsEvent('@gone:twake.app')
    ])

    const commands = readRoomBotCommands(room)

    expect(commands.map(command => command.name)).toEqual(['help', 'leave'])
    expect(commands[1]).toMatchObject({
      botUserId: BOT,
      description: 'Ask for days off',
      argumentNames: ['days', 'reason'],
      isLastArgumentVariadic: true
    })
  })

  it('reads the stable event type too', () => {
    const room = makeRoom([joined(BOT), commandsEvent(BOT, 'm.bot.commands')])

    expect(readRoomBotCommands(room)).toHaveLength(2)
  })
})

describe('isBotMember', () => {
  it('knows a bot by its commands or by its id', () => {
    const room = makeRoom([joined(BOT), commandsEvent(BOT)])

    expect(isBotMember(room, BOT)).toBe(true)
    expect(isBotMember(room, '@hermes_rh:twake.app')).toBe(true)
    expect(isBotMember(room, ME)).toBe(false)
  })

  it('knows a bot whose id ends in « -bot » or « _bot », with no commands', () => {
    const room = makeRoom([joined('@cguyon-bot:linagora.com')])

    expect(isBotMember(room, '@cguyon-bot:linagora.com')).toBe(true)
    expect(isBotMember(room, '@cs_bridge_bot:linagora.com')).toBe(true)
    expect(isBotMember(room, '@robot:linagora.com')).toBe(false)
    expect(isBotMember(room, '@abbot-smith:linagora.com')).toBe(false)
  })
})

describe('buildCommandContent', () => {
  it('names the command and its arguments for the bot', () => {
    const [, leave] = readRoomBotCommands(
      makeRoom([joined(BOT), commandsEvent(BOT)])
    )
    if (!leave) throw new Error('no command')

    expect(buildCommandContent('!leave 3 sick and tired', leave)).toEqual({
      'org.matrix.msc4332.command': {
        syntax: 'leave {days} {reason...}',
        arguments: { days: '3', 'reason...': ['sick', 'and', 'tired'] }
      }
    })
  })
})

describe('peopleRoomName', () => {
  it('names a room after its people, never the assistant brought in', () => {
    const room = makeRoom([
      joined(ME),
      joined('@michel:twake.app'),
      joined('@bot_me:twake.app')
    ])
    expect(peopleRoomName(room)).toBe('@michel:twake.app')
  })

  it('leaves the name to the SDK when no bot is there', () => {
    expect(
      peopleRoomName(makeRoom([joined(ME), joined('@michel:twake.app')]))
    ).toBeNull()
  })

  it('words it as the SDK, counting the people not loaded yet', () => {
    const room = makeRoom([
      joined(ME),
      joined('@zoe:twake.app'),
      joined('@anna:twake.app'),
      joined('@bot_me:twake.app')
    ])
    expect(peopleRoomName(room)).toBe('@anna:twake.app and @zoe:twake.app')
    // Sliding sync loads the members lazily: two more joined, not loaded
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setJoinedMemberCount(6)
    expect(peopleRoomName(room)).toBe('@anna:twake.app and 3 others')
  })
})

describe('peopleOfRoom', () => {
  it('knows the people once every member is loaded, not before', () => {
    const room = makeRoom([
      joined(ME),
      joined('@michel:twake.app'),
      joined('@bot_me:twake.app')
    ])
    expect(peopleOfRoom(room)?.map(member => member.userId)).toEqual([
      '@michel:twake.app'
    ])
    // Sliding sync loads the members lazily: one more joined, not loaded
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setJoinedMemberCount(4)
    expect(peopleOfRoom(room)).toBeNull()
  })
})

describe('nameRoomsAfterPeople', () => {
  it('names a room after its people from its first sync on', async () => {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME
    })
    const slidingSync = new SlidingSync(
      'https://matrix.twake.app',
      new Map(),
      {},
      client,
      30_000
    )
    nameRoomsAfterPeople(client, slidingSync)
    // The sync of the SDK, without a network: it reads each room data
    const quiet: Logger = {
      trace: () => undefined,
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
      getChild: () => quiet
    }
    new SlidingSyncSdk(slidingSync, client, {}, { logger: quiet })
    const member = (
      userId: string,
      displayname: string
    ): MSC3575RoomData['required_state'][number] => ({
      type: 'm.room.member',
      state_key: userId,
      sender: userId,
      event_id: `$m-${userId}`,
      origin_server_ts: 1,
      content: { membership: 'join', displayname }
    })
    // The SDK names a new room before it stores it
    await slidingSync.emitPromised(SlidingSyncEvent.RoomData, ROOM_ID, {
      initial: true,
      heroes: [
        { user_id: '@michel:twake.app', displayname: 'Michel' },
        { user_id: '@bot_me:twake.app', displayname: 'bot_me' }
      ],
      joined_count: 3,
      invited_count: 0,
      required_state: [
        member(ME, 'Me'),
        member('@michel:twake.app', 'Michel'),
        member('@bot_me:twake.app', 'bot_me')
      ],
      timeline: []
    } as Partial<MSC3575RoomData> as MSC3575RoomData)

    expect(client.getRoom(ROOM_ID)?.name).toBe('Michel')

    // The person not loaded ($LAZY), only the bot: the heroes name the room
    await slidingSync.emitPromised(SlidingSyncEvent.RoomData, OTHER_ROOM_ID, {
      initial: true,
      heroes: [
        { user_id: '@michel:twake.app', displayname: 'Michel' },
        { user_id: '@bot_me:twake.app', displayname: 'bot_me' }
      ],
      joined_count: 3,
      invited_count: 0,
      required_state: [member(ME, 'Me'), member('@bot_me:twake.app', 'bot_me')],
      timeline: []
    } as Partial<MSC3575RoomData> as MSC3575RoomData)

    expect(client.getRoom(OTHER_ROOM_ID)?.name).toBe('Michel')
  })
})
