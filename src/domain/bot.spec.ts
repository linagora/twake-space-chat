import { botIdOf, ownsBot } from './bot'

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
