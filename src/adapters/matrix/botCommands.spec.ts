import { createClient, EventTimeline, MatrixEvent, Room } from 'matrix-js-sdk'

import {
  buildCommandContent,
  isBotMember,
  parseSyntax,
  readRoomBotCommands
} from './botCommands'

const ME = '@me:twake.app'
const BOT = '@rh:twake.app'
const ROOM_ID = '!room:twake.app'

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
