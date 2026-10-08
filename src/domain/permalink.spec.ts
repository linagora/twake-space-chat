import { eventPermalink, parsePermalink, userPermalink } from './permalink'

describe('permalink', () => {
  it('builds a link with the ids escaped', () => {
    expect(userPermalink('@a:twake.app')).toBe(
      'https://matrix.to/#/%40a%3Atwake.app'
    )
    expect(eventPermalink('!a:twake.app', '$b/c')).toBe(
      'https://matrix.to/#/!a%3Atwake.app/%24b%2Fc'
    )
  })

  it('reads back what it builds', () => {
    expect(parsePermalink(userPermalink('@a:twake.app'))).toEqual({
      kind: 'user',
      userId: '@a:twake.app'
    })
    expect(parsePermalink(eventPermalink('!a:twake.app', '$b/c'))).toEqual({
      kind: 'room',
      roomId: '!a:twake.app',
      eventId: '$b/c'
    })
    expect(parsePermalink('https://matrix.to/#/!a:t')).toEqual({
      kind: 'room',
      roomId: '!a:t',
      eventId: null
    })
  })

  it('leaves other links alone', () => {
    expect(parsePermalink('https://example.org/')).toBeNull()
  })
})

describe('parsePermalink, a room alias', () => {
  it('reads an alias, raw or encoded', () => {
    expect(parsePermalink('https://matrix.to/#/#general:t')).toEqual({
      kind: 'room',
      roomId: '#general:t',
      eventId: null
    })
    expect(parsePermalink('https://matrix.to/#/%23general%3At')).toMatchObject({
      roomId: '#general:t'
    })
  })
})
