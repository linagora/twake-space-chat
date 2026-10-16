import { scrubBreadcrumb, scrubEvent, scrubUrl } from './scrub'

describe('scrubUrl', () => {
  it('hides room, user and event ids, and the tokens', () => {
    const url =
      'https://hs.test/_matrix/client/v3/rooms/!abc:hs.test/send/m.room.message/$Ev3ntId_01234/%40bob%3Ahs.test?access_token=sec&x=1#loginToken=tok'
    const out = scrubUrl(url)
    expect(out).not.toMatch(/abc|Ev3ntId|bob|sec|tok\b/)
    expect(out).toContain('access_token=[redacted]&x=1')
    expect(out).toContain('loginToken=[redacted]')
  })

  it('hides a literal user id and keeps a plain URL', () => {
    expect(scrubUrl('https://a.test/u/@bob:hs.test/x')).toBe(
      'https://a.test/u/[id]/x'
    )
    expect(scrubUrl('https://a.test/rooms/list?page=2')).toBe(
      'https://a.test/rooms/list?page=2'
    )
  })
})

describe('scrubBreadcrumb', () => {
  it('drops the console', () => {
    expect(scrubBreadcrumb({ category: 'console', message: '@bob:x' })).toBe(
      null
    )
  })

  it('redacts url, from and to', () => {
    const out = scrubBreadcrumb({
      category: 'navigation',
      data: { from: '/rooms/!a:b', to: '/rooms/!c:d?loginToken=t', n: 1 }
    })
    expect(out?.data).toEqual({
      from: '/rooms/[id]',
      to: '/rooms/[id]?loginToken=[redacted]',
      n: 1
    })
  })
})

describe('scrubEvent', () => {
  it('scrubs the request URL', () => {
    expect(
      scrubEvent({ request: { url: 'https://a.test/!r:s?access_token=z' } })
        .request?.url
    ).toBe('https://a.test/[id]?access_token=[redacted]')
    expect(scrubEvent({})).toEqual({})
  })
})
