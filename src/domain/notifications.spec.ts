import { DEFAULT_SETTINGS, shouldNotify } from './notifications'

const message = { isOwn: false, isDirect: false, isMention: false }

describe('shouldNotify', () => {
  it('tells a mention even in a muted room, but not in a silent one', () => {
    const mention = { ...message, isMention: true }

    expect(shouldNotify(mention, 'mentions', DEFAULT_SETTINGS)).toBe(true)
    expect(shouldNotify(mention, 'none', DEFAULT_SETTINGS)).toBe(false)
  })

  it('tells other messages by the level of the room, then by the account', () => {
    const groupsQuiet = { directMessages: 'all', groups: 'mentions' } as const

    expect(shouldNotify(message, 'all', DEFAULT_SETTINGS)).toBe(true)
    expect(shouldNotify(message, 'mentions', DEFAULT_SETTINGS)).toBe(false)
    expect(shouldNotify(message, 'all', groupsQuiet)).toBe(false)
    expect(
      shouldNotify({ ...message, isDirect: true }, 'all', groupsQuiet)
    ).toBe(true)
  })

  it('never tells the user about their own message', () => {
    expect(
      shouldNotify(
        { ...message, isOwn: true, isMention: true },
        'all',
        DEFAULT_SETTINGS
      )
    ).toBe(false)
  })
})
