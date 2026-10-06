import {
  findCommandQuery,
  matchCommands,
  prepareCommandText,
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
      command: COMMANDS[1]
    })
  })

  it('leaves any other text as written', () => {
    expect(prepareCommandText('/unknown x', COMMANDS)).toEqual({
      text: '/unknown x',
      command: null
    })
    expect(prepareCommandText('a /gif', COMMANDS).command).toBe(null)
    expect(prepareCommandText('/gifs', COMMANDS).command).toBe(null)
  })
})
