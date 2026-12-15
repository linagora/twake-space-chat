import {
  ASSISTANT_ID_PATTERN,
  BOT_ID_PATTERN,
  findCommandQuery,
  matchCommands,
  prepareCommandText,
  prepareOutgoing,
  type BotCommand
} from './botCommand'

const command = (name: string, syntax = name): BotCommand => ({
  botUserId: '@hermes_rh:t',
  name,
  syntax,
  description: `${name} it`,
  argumentNames: [],
  isLastArgumentVariadic: false
})

const COMMANDS = [
  command('help'),
  command('gif', 'gif {search}'),
  command('model')
]

describe('findCommandQuery', () => {
  it('finds a command only at the very start of the text', () => {
    expect(findCommandQuery('/gi', 3)).toEqual({ start: 0, query: 'gi' })
    expect(findCommandQuery('/', 1)).toEqual({ start: 0, query: '' })
    expect(findCommandQuery('see /gif', 8)).toBe(null)
    expect(findCommandQuery('/gif cats', 9)).toBe(null)
  })
})

describe('matchCommands', () => {
  it('offers the commands that start with the query, as announced', () => {
    expect(matchCommands(COMMANDS, 'M').map(c => c.name)).toEqual(['model'])
    expect(matchCommands(COMMANDS, '').map(c => c.name)).toEqual([
      'help',
      'gif',
      'model'
    ])
  })
})

describe('prepareCommandText', () => {
  it('sends a known command with the « ! » bots listen to', () => {
    expect(prepareCommandText('/gif cats', COMMANDS)).toEqual({
      text: '!gif cats',
      command: COMMANDS[1],
      isEmote: false,
      unknownCommand: null
    })
  })

  it('leaves any other text as written', () => {
    expect(prepareCommandText('a /gif', COMMANDS)).toMatchObject({
      text: 'a /gif',
      command: null,
      unknownCommand: null
    })
    expect(prepareCommandText('/usr/bin is full', COMMANDS)).toMatchObject({
      text: '/usr/bin is full',
      unknownCommand: null
    })
  })

  it('sends /me as an action and /shrug with its shrug', () => {
    expect(prepareCommandText('/me waves', COMMANDS)).toMatchObject({
      text: 'waves',
      isEmote: true
    })
    expect(prepareCommandText('/shrug ok', COMMANDS).text).toBe(
      'ok ¯\\_(ツ)_/¯'
    )
  })

  it('refuses an unknown command, sent as text after « // »', () => {
    expect(prepareCommandText('/gifs', COMMANDS).unknownCommand).toBe('gifs')
    expect(prepareCommandText('/me', COMMANDS).unknownCommand).toBe('me')
    expect(prepareCommandText('//foo bar', COMMANDS)).toMatchObject({
      text: '/foo bar',
      unknownCommand: null
    })
  })
})

describe('prepareOutgoing', () => {
  const bob = { userId: '@bob:t', name: 'Bob' }

  it('trims, reads the command and keeps the mentions the text names', () => {
    expect(
      prepareOutgoing(
        '  /gif cats @Bob ',
        [bob, { ...bob, name: 'Al' }],
        COMMANDS
      )
    ).toEqual({
      error: null,
      text: '!gif cats @Bob',
      mentions: [bob],
      command: COMMANDS[1],
      isEmote: false
    })
  })

  it('refuses an empty text and an unknown command', () => {
    expect(prepareOutgoing('  ', [], COMMANDS).error).toBe('empty_message')
    expect(prepareOutgoing('/nope', [], COMMANDS).error).toBe('unknown_command')
  })
})

describe('a bot known by its id (BOT_ID_PATTERN)', () => {
  it.each([
    ['@bot_a:linagora.com'],
    ['@hermes_rh:twake.app'],
    ['@cguyon-bot:linagora.com'],
    ['@cs-bridge-bot:linagora.com'],
    ['@cs_bridge_bot:linagora.com'],
    // D943: the bot accounts of their owners, `@bot.<owner>.<slug>`
    ['@bot.alice.hermes:linagora.com'],
    ['@bot.jean-pierre.agent-1:twake.app']
  ])('knows %s as a bot', userId => {
    expect(BOT_ID_PATTERN.test(userId)).toBe(true)
  })

  it.each([
    ['@robot:linagora.com'],
    ['@botanist:linagora.com'],
    ['@abbot-smith:linagora.com'],
    ['@bottle-bots:linagora.com'],
    // only the localpart counts, never the server
    ['@alice:my-bot.org'],
    ['@alice:x_bot'],
    ['@alice:bot.org'],
    // `bot.` only opens a localpart: no dot, no bot account
    ['@bot:linagora.com'],
    ['@botanist.smith:linagora.com'],
    ['@robot.alice.hermes:linagora.com']
  ])('takes %s for a person', userId => {
    expect(BOT_ID_PATTERN.test(userId)).toBe(false)
  })
})

describe('the assistant pattern (ASSISTANT_ID_PATTERN) and the bot accounts of D943', () => {
  it('never takes a bot account of an owner for the assistant of twake-harness', () => {
    expect(ASSISTANT_ID_PATTERN.test('@bot_twake_alice:localhost')).toBe(true)
    expect(ASSISTANT_ID_PATTERN.test('@bot.alice.hermes:localhost')).toBe(false)
  })
})
