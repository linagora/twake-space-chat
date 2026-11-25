import {
  messageLink,
  parsePermalink,
  parseRoomAddress,
  roomLink,
  shareLinkOf,
  userPermalink
} from './permalink'

const CHAT = 'https://chat.twake.app'

describe('permalink', () => {
  it('links to a room of Twake Chat, which it opens', () => {
    const link = roomLink(CHAT, '!a:twake.app')
    expect(link).toBe(`${CHAT}/rooms/!a%3Atwake.app`)
    expect(parsePermalink(link, CHAT)).toMatchObject({ roomId: '!a:twake.app' })
  })

  it('builds a link with the ids escaped', () => {
    expect(userPermalink('@a:twake.app')).toBe(
      'https://matrix.to/#/%40a%3Atwake.app'
    )
    expect(messageLink(CHAT, '!a:twake.app', '$b/c')).toBe(
      'https://chat.twake.app/rooms/!a%3Atwake.app?event=%24b%2Fc'
    )
  })

  it('reads back a message link of Twake Chat, served where it is told', () => {
    const link = messageLink(CHAT, '!a:twake.app', '$b/c')

    expect(parsePermalink(link, CHAT)).toEqual({
      kind: 'room',
      roomId: '!a:twake.app',
      eventId: '$b/c',
      via: []
    })
    expect(parsePermalink(link, 'https://other.twake.app')).toBeNull()
    expect(parsePermalink(`${CHAT}/settings`, CHAT)).toBeNull()
  })

  it('reads back what it builds', () => {
    expect(parsePermalink(userPermalink('@a:twake.app'), CHAT)).toEqual({
      kind: 'user',
      userId: '@a:twake.app'
    })
    expect(
      parsePermalink('https://matrix.to/#/!a%3Atwake.app/%24b%2Fc', CHAT)
    ).toEqual({
      kind: 'room',
      roomId: '!a:twake.app',
      eventId: '$b/c',
      via: []
    })
    expect(parsePermalink('https://matrix.to/#/!a:t', CHAT)).toEqual({
      kind: 'room',
      roomId: '!a:t',
      eventId: null,
      via: []
    })
  })

  it('leaves other links alone', () => {
    expect(parsePermalink('https://example.org/', CHAT)).toBeNull()
  })
})

// Issue #1446: any member may send a link whose escapes cannot be decoded;
// it is a plain web link, never a crash of every reader's app
describe('parsePermalink, a link with a broken escape', () => {
  it.each([
    ['a person', 'https://matrix.to/#/%40%E0'],
    ['a room id', 'https://matrix.to/#/%21%E0'],
    ['a room alias', 'https://matrix.to/#/%23%E0'],
    ['a message', 'https://matrix.to/#/!a:t/%24%E0'],
    ['a room of Twake Chat', `${CHAT}/rooms/%E0`],
    ['a message of Twake Chat', `${CHAT}/rooms/%E0?event=%24b`]
  ])('reads a link to %s as no permalink', (_, href) => {
    expect(parsePermalink(href, CHAT)).toBeNull()
  })

  it('offers no room to join for such an address', () => {
    expect(
      parseRoomAddress('https://matrix.to/#/%21%E0', 'twake.app')
    ).toBeNull()
  })
})

describe('parsePermalink, a room alias', () => {
  it('reads an alias, raw or encoded', () => {
    expect(parsePermalink('https://matrix.to/#/#general:t', CHAT)).toEqual({
      kind: 'room',
      roomId: '#general:t',
      eventId: null,
      via: []
    })
    expect(
      parsePermalink('https://matrix.to/#/%23general%3At', CHAT)
    ).toMatchObject({
      roomId: '#general:t'
    })
  })
})

describe('parsePermalink, the servers to join through', () => {
  it('reads the via of a matrix.to link', () => {
    // A room id has no server since room version 12: the link names some
    expect(
      parsePermalink(
        'https://matrix.to/#/!nD4Jy1hp0We0VmIM?via=matrix.org&via=element.io',
        CHAT
      )
    ).toEqual({
      kind: 'room',
      roomId: '!nD4Jy1hp0We0VmIM',
      eventId: null,
      via: ['matrix.org', 'element.io']
    })
    expect(
      parsePermalink('https://matrix.to/#/!a/%24b?via=t.org', CHAT)
    ).toMatchObject({ eventId: '$b', via: ['t.org'] })
  })

  it('reads the via of a link of Twake Chat', () => {
    expect(
      parsePermalink(`${CHAT}/rooms/!a?event=%24b&via=t.org`, CHAT)
    ).toMatchObject({ roomId: '!a', eventId: '$b', via: ['t.org'] })
  })
})

// The share link of the info of a room: every room but a direct one has one,
// by its alias, else by its id with the servers to join through (a room
// version 12 id names no server)
describe('the share link of a room', () => {
  it('names the servers to join through, one via each', () => {
    const link = roomLink(CHAT, '!opaque', ['a.org', 'b.org'])

    expect(link).toBe(`${CHAT}/rooms/!opaque?via=a.org&via=b.org`)
    expect(parsePermalink(link, CHAT)).toMatchObject({
      roomId: '!opaque',
      via: ['a.org', 'b.org']
    })
  })

  it('opens a room with an alias by its alias, with no via', () => {
    expect(
      shareLinkOf(CHAT, {
        roomId: '!opaque',
        shareAlias: '#general:twake.app',
        shareVia: ['twake.app']
      })
    ).toBe(`${CHAT}/rooms/%23general%3Atwake.app`)
  })

  it('opens a room without an alias by its id, through its servers', () => {
    expect(
      shareLinkOf(CHAT, {
        roomId: '!opaque',
        shareAlias: null,
        shareVia: ['twake.app']
      })
    ).toBe(`${CHAT}/rooms/!opaque?via=twake.app`)
  })
})

describe('parseRoomAddress (join a room of another server by its address)', () => {
  const OWN = 'twake.app'

  it('reads a room alias of another server', () => {
    expect(parseRoomAddress('#room:other.org', OWN)).toEqual({
      roomId: '#room:other.org',
      via: ['other.org']
    })
  })

  it('reads a room id of another server, trimmed', () => {
    expect(parseRoomAddress('  !abc:other.org \n', OWN)).toEqual({
      roomId: '!abc:other.org',
      via: ['other.org']
    })
  })

  it('reads a server with a port', () => {
    expect(parseRoomAddress('#room:localhost:8008', OWN)).toEqual({
      roomId: '#room:localhost:8008',
      via: ['localhost:8008']
    })
  })

  it('reads a matrix.to room link, with the servers it names once each', () => {
    expect(
      parseRoomAddress(
        'https://matrix.to/#/%23room:other.org?via=third.org&via=other.org',
        OWN
      )
    ).toEqual({ roomId: '#room:other.org', via: ['other.org', 'third.org'] })
  })

  it('reads a matrix.to link to a room id', () => {
    expect(
      parseRoomAddress('https://matrix.to/#/!abc:other.org?via=other.org', OWN)
    ).toEqual({ roomId: '!abc:other.org', via: ['other.org'] })
  })

  it('offers nothing for a room of the own server (the directory finds it)', () => {
    expect(parseRoomAddress('#room:twake.app', OWN)).toBeNull()
    expect(parseRoomAddress('!abc:twake.app', OWN)).toBeNull()
    expect(
      parseRoomAddress('https://matrix.to/#/%23room:twake.app', OWN)
    ).toBeNull()
  })

  it.each([
    ['a message link', 'https://matrix.to/#/!abc:other.org/$event:other.org'],
    ['a user link', 'https://matrix.to/#/@bob:other.org'],
    ['a web page', 'https://example.com/page'],
    ['a bare https scheme', 'https://'],
    [
      'an alias in the hash of another site',
      'https://other.org/#room:other.org'
    ],
    ['a user id', '@bob:other.org'],
    ['plain words', 'general chat'],
    ['an empty text', '   '],
    ['an alias with no server', '#room'],
    ['an alias with an empty name', '#:other.org'],
    ['an alias with an empty server', '#room:'],
    ['spaces inside', '#my room:other.org'],
    ['two addresses', '#a:other.org #b:other.org']
  ])('offers nothing for %s', (_name, text) => {
    expect(parseRoomAddress(text, OWN)).toBeNull()
  })

  describe('room version 12 ids, which name no server (D581)', () => {
    it.each([
      ['https://matrix.to/#/!opaqueid?via=matrix.org'],
      ['https://matrix.to/#/%21opaqueid?via=matrix.org']
    ])('reads %s through the servers it names', link => {
      expect(parseRoomAddress(link, OWN)).toEqual({
        roomId: '!opaqueid',
        via: ['matrix.org']
      })
    })

    it('keeps several servers once each', () => {
      expect(
        parseRoomAddress(
          'https://matrix.to/#/!opaqueid?via=matrix.org&via=other.org&via=matrix.org',
          OWN
        )
      ).toEqual({ roomId: '!opaqueid', via: ['matrix.org', 'other.org'] })
    })

    it('offers it when at least one server is another one, vias as given', () => {
      expect(
        parseRoomAddress(
          'https://matrix.to/#/!opaqueid?via=twake.app&via=matrix.org',
          OWN
        )
      ).toEqual({ roomId: '!opaqueid', via: ['twake.app', 'matrix.org'] })
    })

    it.each([
      ['a link with no server', 'https://matrix.to/#/!opaqueid'],
      ['a bare id', '!opaqueid'],
      [
        'a link through the own server alone',
        'https://matrix.to/#/!opaqueid?via=twake.app'
      ],
      [
        'a link through the own server twice',
        'https://matrix.to/#/!opaqueid?via=twake.app&via=twake.app'
      ]
    ])('offers nothing for %s', (_name, text) => {
      expect(parseRoomAddress(text, OWN)).toBeNull()
    })
  })
})
