/** @jest-environment jsdom */
import { sanitizeMessageHtml } from './sanitizeMessageHtml'

describe('sanitizeMessageHtml', () => {
  it('keeps formatting and opens links outside the app', () => {
    const html = sanitizeMessageHtml(
      '<p><strong>Hi</strong> see <a href="https://twake.app">this</a></p>'
    )

    expect(html).toContain('<strong>Hi</strong>')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noreferrer noopener"')
  })

  it('removes scripts, handlers and dangerous links', () => {
    const html = sanitizeMessageHtml(
      '<img src=x onerror="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)">x</a>'
    )

    expect(html).not.toMatch(/onerror|<script|javascript:|<img/)
  })

  it('drops the quote of a reply', () => {
    expect(
      sanitizeMessageHtml(
        '<mx-reply><blockquote>old</blockquote></mx-reply>new'
      )
    ).toBe('new')
  })

  it('keeps a spoiler, reachable by the keyboard', () => {
    expect(
      sanitizeMessageHtml('<span data-mx-spoiler="">Bruce dies</span>')
    ).toBe('<span data-mx-spoiler="" tabindex="0">Bruce dies</span>')
  })
})

describe('sanitizeMessageHtml, bare addresses', () => {
  it('links addresses written in the text, outside links and code', () => {
    const html = sanitizeMessageHtml(
      '<p>see https://a.b/x. and www.c.d</p><code>https://no.link</code><a href="https://e.f">https://e.f</a>'
    )
    const dom = new DOMParser().parseFromString(html, 'text/html')
    const links = [...dom.querySelectorAll('a')]

    expect(links.map(a => a.getAttribute('href'))).toEqual([
      'https://a.b/x',
      'https://www.c.d',
      'https://e.f'
    ])
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noreferrer noopener')
    }
    expect(dom.querySelector('code a')).toBeNull()
  })

  it('keeps links of a quoted reply body, an edit or a caption (same path)', () => {
    expect(
      sanitizeMessageHtml('<mx-reply>x</mx-reply>re: https://a.b')
    ).toContain('<a href="https://a.b"')
  })

  it('does not link a matrix.to alias without a server, and links the full web address', () => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(
      '<p>preprod ([PR <a href="https://matrix.to/#/#2038](https://github.com">#2038](https:&#47;&#47;github.com</a>/linagora/twake-calendar-frontend/pull/2038)). Could</p>'
    )
    const hrefs = [...dom.querySelectorAll('a[href]')].map(a =>
      a.getAttribute('href')
    )

    expect(hrefs).toEqual([
      'https://github.com/linagora/twake-calendar-frontend/pull/2038'
    ])
  })

  it('keeps a real matrix.to room alias as a link', () => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(
      '<a href="https://matrix.to/#/#general:linagora.com">#general:linagora.com</a>'
    )

    expect(dom.querySelector('a')?.getAttribute('href')).toBe(
      'https://matrix.to/#/#general:linagora.com'
    )
  })

  it('keeps a matrix.to room alias whose colon is percent-encoded as a link', () => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(
      '<a href="https://matrix.to/#/#general%3Alinagora.com">#general:linagora.com</a>'
    )

    expect(dom.querySelector('a')?.getAttribute('href')).toBe(
      'https://matrix.to/#/#general%3Alinagora.com'
    )
  })

  it('keeps a matrix.to room alias with a server port as a link', () => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(
      '<a href="https://matrix.to/#/#room:localhost:8008">#room:localhost:8008</a>'
    )

    expect(dom.querySelector('a')?.getAttribute('href')).toBe(
      'https://matrix.to/#/#room:localhost:8008'
    )
  })

  it('turns a matrix.to alias without a server into plain text', () => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(
      '<a href="https://matrix.to/#/#2038">#2038</a>'
    )

    expect(dom.querySelector('a')).toBeNull()
    expect(dom.textContent).toBe('#2038')
  })
})

/*
 * D651, privacy of analytics: a click is named by the nearest `data-testid`.
 * A message's HTML is written by its sender, so it never carries a test id
 * the sender chose; its links carry the one static id of the app. The Matrix
 * `data-mx-*` attributes (colour, background, spoiler, maths) still work.
 */
describe('sanitizeMessageHtml, test ids of the sender (D651)', () => {
  const testIdsOf = (html: string): string[] =>
    [
      ...new DOMParser()
        .parseFromString(sanitizeMessageHtml(html), 'text/html')
        .querySelectorAll('[data-testid]')
    ].map(
      node =>
        `${node.tagName.toLowerCase()}:${String(node.getAttribute('data-testid'))}`
    )

  it.each([
    ['a span', '<span data-testid="zorg-vexmira">hi</span>'],
    ['a paragraph', '<p data-testid="zorg-vexmira">hi</p>'],
    ['a strong', '<strong data-testid="zorg-vexmira">hi</strong>'],
    [
      'a span inside a link',
      '<a href="https://a.b"><span data-testid="zorg-vexmira">hi</span></a>'
    ]
  ])('drops a test id the sender put on %s', (_case, html) => {
    expect(testIdsOf(html).filter(id => id.includes('zorg'))).toEqual([])
  })

  it('replaces a test id the sender put on a link with the static one', () => {
    expect(
      testIdsOf('<a href="https://a.b" data-testid="zorg-vexmira">hi</a>')
    ).toEqual(['a:message-link'])
  })

  it('gives every link of a formatted body, bare addresses too, the static id', () => {
    expect(
      testIdsOf(
        '<p><a href="https://a.b">a</a> and https://c.d</p><ul><li><em>www.e.f</em></li></ul>'
      )
    ).toEqual(['a:message-link', 'a:message-link', 'a:message-link'])
  })

  it.each([
    ['colour', '<span data-mx-color="#ff0000">red</span>'],
    ['background', '<span data-mx-bg-color="#00ff00">green</span>'],
    [
      'colour and background',
      '<span data-mx-color="#ff0000" data-mx-bg-color="#00ff00">both</span>'
    ],
    ['maths', '<span data-mx-maths="x^2">x²</span>']
  ])('keeps the Matrix %s attributes', (_case, html) => {
    expect(sanitizeMessageHtml(html)).toBe(html)
  })

  it('keeps a spoiler with its reason', () => {
    expect(
      sanitizeMessageHtml('<span data-mx-spoiler="plot">Bruce dies</span>')
    ).toBe('<span data-mx-spoiler="plot" tabindex="0">Bruce dies</span>')
  })
})

describe('sanitizeMessageHtml, Matrix ids', () => {
  it('links a Matrix user id written in a formatted message', () => {
    expect(sanitizeMessageHtml('<p>ping @work:twake.app</p>')).toContain(
      '<a href="https://matrix.to/#/@work:twake.app"'
    )
  })
})
