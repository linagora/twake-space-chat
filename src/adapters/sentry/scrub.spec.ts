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
        .request.url
    ).toBe('https://a.test/[id]?access_token=[redacted]')
    expect(scrubEvent({})).toEqual({})
  })

  it('keeps the debug ids that find the source maps', () => {
    const debugMeta = {
      images: [
        {
          type: 'sourcemap',
          code_file: 'https://chat.test/static/js/index.0a1b2c3d.js',
          debug_id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
        }
      ]
    }
    expect(
      scrubEvent({ message: 'failed', debug_meta: debugMeta }).debug_meta
    ).toEqual(debugMeta)
  })
})

describe('scrubEvent, the texts of an event', () => {
  const event = {
    message: 'failed for @alice:ex.org in !abc:ex.org',
    exception: {
      values: [
        { type: 'Error', value: 'bad $Ev3ntId_01234 access_token=xyz' },
        { type: 'Error', value: 'loginToken=xyz on @alice:ex.org' }
      ]
    },
    breadcrumbs: [
      { category: 'fetch', message: 'GET !abc:ex.org?loginToken=xyz' }
    ],
    request: {
      headers: { Referer: 'https://a.test/rooms/!abc:ex.org?access_token=xyz' }
    }
  }

  it('hides ids and tokens in the message, the exceptions, the breadcrumbs and the Referer', () => {
    const out = scrubEvent(event)
    expect(JSON.stringify(out)).not.toMatch(/alice|abc|Ev3ntId|xyz/)
    expect(out.exception.values[0]?.value).toBe(
      'bad [id] access_token=[redacted]'
    )
    expect(out.request.headers.Referer).toBe(
      'https://a.test/rooms/[id]?access_token=[redacted]'
    )
  })

  it('keeps the other fields', () => {
    const out = scrubEvent(event)
    expect(out.exception.values[0]?.type).toBe('Error')
    expect(out.breadcrumbs[0]?.category).toBe('fetch')
  })
})

const CLICK =
  'body > div#root > button.css-1x[aria-label="Alice Martin"][title="Room Secret"][alt="Bob"][name="Carol"]'
const NAMES = /Alice|Martin|Room Secret|Bob|Carol/

describe('scrubBreadcrumb, the element of a click or an input', () => {
  it.each(['ui.click', 'ui.input'])(
    'hides the names an element shows in a %s',
    category => {
      const out = scrubBreadcrumb({ category, message: CLICK })
      expect(out?.message).not.toMatch(NAMES)
      expect(out?.message).toContain('button')
    }
  )

  it('keeps a message with no such attribute', () => {
    expect(
      scrubBreadcrumb({ category: 'ui.click', message: 'div#root > button.x' })
        ?.message
    ).toBe('div#root > button.x')
  })
})

describe('scrubEvent, the element of a click or an input', () => {
  it('hides the names in the breadcrumbs of an event', () => {
    const out = scrubEvent({
      breadcrumbs: [{ category: 'ui.click', message: CLICK }]
    })
    expect(JSON.stringify(out)).not.toMatch(NAMES)
  })
})

describe('the OIDC callbacks', () => {
  it('hides code, state and id_token in a query or a fragment', () => {
    const out = scrubUrl(
      'https://chat.test/oidc/callback?code=abc123&state=xyz789#id_token=eyJhbGci.x.y'
    )
    expect(out).not.toMatch(/abc123|xyz789|eyJ/)
    expect(out).toContain('code=[redacted]')
    expect(out).toContain('state=[redacted]')
    expect(out).toContain('id_token=[redacted]')
  })

  it('hides them in the messages of an event', () => {
    const out = scrubEvent({
      message: 'back on /accounts/callback?code=abc123&state=xyz789',
      breadcrumbs: [{ message: 'GET /embed/callback#id_token=eyJabc' }]
    })
    expect(JSON.stringify(out)).not.toMatch(/abc123|xyz789|eyJabc/)
  })

  it('keeps a word that holds code without an equal sign', () => {
    expect(scrubUrl('failed with errcode M_FORBIDDEN, statecode')).toBe(
      'failed with errcode M_FORBIDDEN, statecode'
    )
  })
})

describe('scrubBreadcrumb, the names of the elements', () => {
  it('keeps the message of a breadcrumb that is not a click or an input', () => {
    const message = 'GET button[aria-label="x"]'
    expect(scrubBreadcrumb({ category: 'navigation', message })?.message).toBe(
      message
    )
    expect(scrubBreadcrumb({ category: 'fetch', message })?.message).toBe(
      message
    )
  })

  it.each([
    [
      'button.x[aria-label="Jean "JJ" Dupont"][type="button"]',
      'button.x[type="button"]'
    ],
    ['span.y[title="A "B" C"][alt="D "E""]', 'span.y']
  ])('hides a name that holds quotes: %s', (message, kept) => {
    const crumb = { category: 'ui.click', message }
    const names = /Jean|JJ|Dupont|\bA\b|\bB\b|\bC\b|\bD\b|\bE\b/
    const fromBreadcrumb = scrubBreadcrumb(crumb)?.message
    const fromEvent = scrubEvent({ breadcrumbs: [crumb] }).breadcrumbs[0]
      ?.message
    for (const out of [fromBreadcrumb, fromEvent]) {
      expect(out).not.toMatch(names)
      expect(out).toBe(kept)
    }
  })

  it('passes a click with no message and leaves it without one', () => {
    const out = scrubBreadcrumb({ category: 'ui.click' })
    expect(out).toEqual({ category: 'ui.click' })
    expect(out).not.toHaveProperty('message')
  })
})
