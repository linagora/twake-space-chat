import { messageLink, parsePermalink, userPermalink } from './permalink'

const CHAT = 'https://chat.twake.app'

describe('permalink', () => {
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
      eventId: '$b/c'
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
      eventId: '$b/c'
    })
    expect(parsePermalink('https://matrix.to/#/!a:t', CHAT)).toEqual({
      kind: 'room',
      roomId: '!a:t',
      eventId: null
    })
  })

  it('leaves other links alone', () => {
    expect(parsePermalink('https://example.org/', CHAT)).toBeNull()
  })
})

describe('parsePermalink, a room alias', () => {
  it('reads an alias, raw or encoded', () => {
    expect(parsePermalink('https://matrix.to/#/#general:t', CHAT)).toEqual({
      kind: 'room',
      roomId: '#general:t',
      eventId: null
    })
    expect(
      parsePermalink('https://matrix.to/#/%23general%3At', CHAT)
    ).toMatchObject({
      roomId: '#general:t'
    })
  })
})
