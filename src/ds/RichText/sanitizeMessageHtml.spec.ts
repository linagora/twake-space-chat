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

// Clément, 2026-11-25: an e-mail written in a message is clickable, in a
// formatted message too
describe('sanitizeMessageHtml, e-mail addresses', () => {
  const linksOf = (html: string): { href: string | null; text: string }[] => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(html)
    return [...dom.querySelectorAll('a')].map(a => ({
      href: a.getAttribute('href'),
      text: a.textContent
    }))
  }

  it('links an e-mail written in the text to mailto:, without the end of the sentence', () => {
    expect(
      linksOf('<p>write to <strong>bob.smith+x@linagora.com</strong>.</p>')
    ).toEqual([
      {
        href: 'mailto:bob.smith+x@linagora.com',
        text: 'bob.smith+x@linagora.com'
      }
    ])
    expect(sanitizeMessageHtml('<p>write to bob@linagora.com.</p>')).toContain(
      '<a href="mailto:bob@linagora.com"'
    )
  })

  it('never links the domain of an e-mail as a web address', () => {
    expect(linksOf('<p>bob@linagora.com</p>').map(link => link.href)).toEqual([
      'mailto:bob@linagora.com'
    ])
  })

  it('keeps a mailto: link the sender wrote', () => {
    expect(
      linksOf('<a href="mailto:ann@twake.test">Ann</a> or ann@twake.test')
    ).toEqual([
      { href: 'mailto:ann@twake.test', text: 'Ann' },
      { href: 'mailto:ann@twake.test', text: 'ann@twake.test' }
    ])
  })

  it('leaves an e-mail in code, or inside a link, as it is', () => {
    expect(
      linksOf(
        '<code>bob@linagora.com</code><a href="https://a.b">bob@linagora.com</a>'
      )
    ).toEqual([{ href: 'https://a.b', text: 'bob@linagora.com' }])
  })

  it('gives the link of an e-mail a static test id of the app (D651)', () => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(
      '<p>bob@linagora.com <a href="mailto:ann@twake.test" data-testid="zorg">Ann</a></p>'
    )
    const ids = [...dom.querySelectorAll('a')].map(a =>
      a.getAttribute('data-testid')
    )
    expect(ids).toHaveLength(2)
    expect(ids.filter(id => !id || id.includes('zorg'))).toEqual([])
  })

  it('never takes a Matrix user id for an e-mail', () => {
    expect(linksOf('<p>ping @bob:linagora.com</p>')).toEqual([
      {
        href: 'https://matrix.to/#/@bob:linagora.com',
        text: '@bob:linagora.com'
      }
    ])
  })
})

// A mailto: link opened in a new tab leaves a blank tab behind: only the
// links to the web open outside the app in a new tab
describe('sanitizeMessageHtml, the tab a link opens in', () => {
  const targetsOf = (html: string): Record<string, string | null> => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(html)
    return Object.fromEntries(
      [...dom.querySelectorAll('a')].map(a => [
        a.textContent,
        a.getAttribute('target')
      ])
    )
  }

  it('opens no new tab for a mailto: link, the sender’s or one of an address in the text', () => {
    expect(
      targetsOf(
        '<p><a href="mailto:ann@twake.test">Ann</a> or bob@linagora.com</p>'
      )
    ).toEqual({ Ann: null, 'bob@linagora.com': null })
  })

  it('still opens a web link in a new tab, the sender’s or one of an address in the text', () => {
    expect(
      targetsOf('<p><a href="https://twake.app">Twake</a> or https://a.b</p>')
    ).toEqual({ Twake: '_blank', 'https://a.b': '_blank' })
  })
})

// The Matrix spec allows table, caption, thead, tbody, tr, th and td in the
// formatted body of m.room.message
describe('sanitizeMessageHtml, tables', () => {
  const sanitized = (html: string): HTMLElement => {
    const dom = document.createElement('div')
    dom.innerHTML = sanitizeMessageHtml(html)
    return dom
  }

  it('keeps a table with its caption, its head and its cells', () => {
    const dom = sanitized(
      '<table><caption>Servers</caption><thead><tr><th>Name</th><th>State</th></tr></thead><tbody><tr><td>dev</td><td>up</td></tr></tbody></table>'
    )

    const textsOf = (selector: string): (string | null)[] =>
      [...dom.querySelectorAll(selector)].map(node => node.textContent)
    expect(textsOf('table > caption')).toEqual(['Servers'])
    expect(textsOf('table > thead > tr > th')).toEqual(['Name', 'State'])
    expect(textsOf('table > tbody > tr > td')).toEqual(['dev', 'up'])
  })

  it('drops the attributes the sender put on the parts of a table', () => {
    const own =
      'style="position:fixed" class="zorg" id="zorg" onclick="alert(1)" width="9000" data-testid="zorg"'
    const dom = sanitized(
      `<table ${own}><caption ${own}>c</caption><thead ${own}><tr ${own}><th ${own}>h</th></tr></thead><tbody ${own}><tr ${own}><td ${own}>d</td></tr></tbody></table>`
    )

    const parts = [
      ...dom.querySelectorAll('table, caption, thead, tbody, tr, th, td')
    ]
    expect(parts).toHaveLength(8)
    expect(
      dom.querySelectorAll(
        '[style*="fixed"], .zorg, #zorg, [onclick], [width], [data-testid="zorg"]'
      )
    ).toHaveLength(0)
  })

  it('keeps the links of a cell, and links its bare addresses', () => {
    const dom = sanitized(
      '<table><tbody><tr><td><a href="https://twake.app">Twake</a></td><td>https://a.b</td></tr></tbody></table>'
    )

    expect(
      [...dom.querySelectorAll('td > a')].map(a => [
        a.textContent,
        a.getAttribute('href'),
        a.getAttribute('rel')
      ])
    ).toEqual([
      ['Twake', 'https://twake.app', 'noreferrer noopener'],
      ['https://a.b', 'https://a.b', 'noreferrer noopener']
    ])
  })

  it('drops a script in a cell, and keeps the text of the cell', () => {
    const dom = sanitized(
      '<table><tbody><tr><td>safe<script>alert(1)</script></td></tr></tbody></table>'
    )

    expect(dom.querySelector('script')).toBeNull()
    expect(dom.querySelector('td')?.textContent).toBe('safe')
  })

  it('puts each table in a box the keyboard can reach, so a wide table scrolls with the arrow keys', () => {
    const dom = sanitized(
      '<table><tbody><tr><td>a</td></tr></tbody></table><table><tbody><tr><td>b</td></tr></tbody></table>'
    )

    const boxes = [...dom.querySelectorAll('[data-table-scroll]')]
    expect(boxes).toHaveLength(2)
    for (const box of boxes) {
      expect(box.getAttribute('tabindex')).toBe('0')
      expect(box.querySelectorAll(':scope > table')).toHaveLength(1)
    }
  })

  it('does not let a sender forge the scroll box with data-table-scroll on their own tags', () => {
    const dom = sanitized(
      '<p><span data-table-scroll="" tabindex="0">x</span></p><table><tbody><tr><td data-table-scroll="">y</td></tr></tbody></table>'
    )

    expect(dom.querySelectorAll('span[data-table-scroll]')).toHaveLength(0)
    expect(dom.querySelectorAll('td[data-table-scroll]')).toHaveLength(0)
    expect(dom.querySelectorAll('[data-table-scroll]')).toHaveLength(1)
    expect(dom.querySelector('span')?.hasAttribute('tabindex')).toBe(false)
  })

  it('does not let a sender forge the frame nor the slot of the expand button, and gives each table one frame with its scroll box then one empty slot', () => {
    const dom = sanitized(
      '<p><span data-table-wrap="" data-table-slot="">x</span></p><table><tbody><tr><td data-table-wrap="" data-table-slot="">y</td></tr></tbody></table><table><tbody><tr><td>z</td></tr></tbody></table>'
    )

    expect(
      dom.querySelectorAll('p span[data-table-wrap], p span[data-table-slot]')
    ).toHaveLength(0)
    expect(
      dom.querySelectorAll('td[data-table-wrap], td[data-table-slot]')
    ).toHaveLength(0)
    const frames = [...dom.querySelectorAll('[data-table-wrap]')]
    expect(frames).toHaveLength(2)
    expect(dom.querySelectorAll('[data-table-slot]')).toHaveLength(2)
    for (const frame of frames) {
      expect(frame.children).toHaveLength(2)
      expect(frame.children.item(0)?.hasAttribute('data-table-scroll')).toBe(
        true
      )
      expect(frame.children.item(1)?.hasAttribute('data-table-slot')).toBe(true)
      expect(frame.children.item(1)?.childNodes).toHaveLength(0)
    }
  })

  it('keeps the number an ordered list starts at', () => {
    const dom = sanitized('<ol start="5"><li>a</li></ol>')

    expect(dom.querySelector('ol')?.getAttribute('start')).toBe('5')
  })

  it('drops a script handler next to a non-numeric list start', () => {
    const dom = sanitized('<ol start="x" onclick="alert(1)"><li>a</li></ol>')

    expect(dom.querySelector('ol')?.hasAttribute('onclick')).toBe(false)
    expect(dom.querySelector('ol')?.getAttribute('start')).not.toBe('x')
  })
})
