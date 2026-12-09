// Clément, 2026-12-03: the first link of a message that points at a room
// without an event draws the card of the room. A link with an event is the
// card of a message (D827), which wins.
import { parsePermalink } from '@/domain/permalink'

import { findRoomLink } from './LinkedRoom'

const APP = 'https://chat.test'
const parse = (href: string): ReturnType<typeof parsePermalink> =>
  parsePermalink(href, APP)

describe('findRoomLink', () => {
  it('finds a link of Twake Chat to a room, with its servers', () => {
    const href = `${APP}/rooms/${encodeURIComponent('!a:other.org')}?via=other.org&via=hop.org`

    expect(findRoomLink([href], parse)).toEqual({
      href,
      roomId: '!a:other.org',
      via: ['other.org', 'hop.org']
    })
  })

  it('finds a matrix.to link to a room id and to an alias', () => {
    const byId = `https://matrix.to/#/${encodeURIComponent('!a:other.org')}?via=other.org`
    const byAlias = 'https://matrix.to/#/%23club:other.org'

    expect(findRoomLink([byId], parse)).toMatchObject({
      roomId: '!a:other.org',
      via: ['other.org']
    })
    expect(findRoomLink([byAlias], parse)).toMatchObject({
      roomId: '#club:other.org',
      via: []
    })
  })

  it('takes the first link to a room, after links to nothing', () => {
    const first = `${APP}/rooms/%21a%3Aother.org`
    const second = `${APP}/rooms/%21b%3Aother.org`

    expect(
      findRoomLink(['https://example.org/x', first, second], parse)?.href
    ).toBe(first)
  })

  it('skips a link to a message: its card is another one', () => {
    const message = `${APP}/rooms/%21a%3Aother.org?event=%24e`
    const room = `${APP}/rooms/%21b%3Aother.org`

    expect(findRoomLink([message], parse)).toBeNull()
    expect(findRoomLink([message, room], parse)?.href).toBe(room)
  })

  it('finds nothing in a person link, a web link or no link', () => {
    expect(
      findRoomLink(['https://matrix.to/#/@bob:other.org'], parse)
    ).toBeNull()
    expect(findRoomLink(['https://example.org/page'], parse)).toBeNull()
    expect(findRoomLink([], parse)).toBeNull()
  })
})
