import { DEFAULT_SETTINGS, shouldNotify } from './notifications'

const message = { isOwn: false, isDirect: false, isMention: false }

describe('shouldNotify', () => {
  it('tells a mention even in a muted room, but not in a silent one', () => {
    const mention = { ...message, isMention: true }

    expect(shouldNotify(mention, 'mentions', DEFAULT_SETTINGS)).toBe(true)
    expect(shouldNotify(mention, 'none', DEFAULT_SETTINGS)).toBe(false)
  })

  it('tells other messages by the level of the room, then by the account', () => {
    const groupsQuiet = { ...DEFAULT_SETTINGS, groups: 'mentions' } as const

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

  // D60: a thread reply tells the user only as the unread badge counts it
  it('stays quiet for a reply in a thread the user does not follow', () => {
    const reply = { ...message, thread: { isFollowing: false, isMuted: false } }

    expect(shouldNotify(reply, 'all', DEFAULT_SETTINGS)).toBe(false)
    expect(
      shouldNotify({ ...reply, isDirect: true }, 'all', DEFAULT_SETTINGS)
    ).toBe(false)
  })

  it('tells a reply in a followed thread as any message of its room', () => {
    const reply = { ...message, thread: { isFollowing: true, isMuted: false } }
    const groupsQuiet = { ...DEFAULT_SETTINGS, groups: 'mentions' } as const

    expect(shouldNotify(reply, 'all', DEFAULT_SETTINGS)).toBe(true)
    expect(shouldNotify(reply, 'mentions', DEFAULT_SETTINGS)).toBe(false)
    expect(shouldNotify(reply, 'none', DEFAULT_SETTINGS)).toBe(false)
    expect(shouldNotify(reply, 'all', groupsQuiet)).toBe(false)
  })

  it('tells a mention of the user in a thread they do not follow', () => {
    const mention = {
      ...message,
      isMention: true,
      thread: { isFollowing: false, isMuted: false }
    }

    expect(shouldNotify(mention, 'all', DEFAULT_SETTINGS)).toBe(true)
  })

  it('tells nothing of a muted thread, not even a mention', () => {
    const muted = { ...message, thread: { isFollowing: true, isMuted: true } }

    expect(shouldNotify(muted, 'all', DEFAULT_SETTINGS)).toBe(false)
    expect(
      shouldNotify({ ...muted, isMention: true }, 'all', DEFAULT_SETTINGS)
    ).toBe(false)
  })

  it('never tells the user about their own reply in a followed thread', () => {
    const own = {
      ...message,
      isOwn: true,
      thread: { isFollowing: true, isMuted: false }
    }

    expect(shouldNotify(own, 'all', DEFAULT_SETTINGS)).toBe(false)
  })
})
