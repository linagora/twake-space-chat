import { botIdOf, offersCommandsOf, ownsBot } from './bot'

describe('the bot of a user', () => {
  it('is named after them', () => {
    expect(botIdOf('@alice:localhost')).toBe('@bot_alice:localhost')
  })

  it('belongs to its owner only', () => {
    expect(ownsBot('@alice:localhost', '@bot_alice:localhost', null)).toBe(true)
    expect(ownsBot('@bob:localhost', '@bot_alice:localhost', null)).toBe(false)
  })

  it('is the one ToM gave, when ToM gave one', () => {
    const mine = '@hermes_demo:localhost'
    expect(ownsBot('@alice:localhost', mine, mine)).toBe(true)
    expect(ownsBot('@alice:localhost', '@bot_alice:localhost', mine)).toBe(
      false
    )
  })
})

describe('the commands offered to a user', () => {
  const creator = '@bot:localhost'

  it('are those of their own bot and of the creator of the platform', () => {
    expect(
      offersCommandsOf(
        '@alice:localhost',
        '@bot_alice:localhost',
        null,
        creator
      )
    ).toBe(true)
    expect(offersCommandsOf('@alice:localhost', creator, null, creator)).toBe(
      true
    )
    expect(
      offersCommandsOf('@alice:localhost', '@bot_bob:localhost', null, creator)
    ).toBe(false)
  })

  it('leave the creator out where the platform names none', () => {
    expect(offersCommandsOf('@alice:localhost', creator, null, null)).toBe(
      false
    )
  })
})
