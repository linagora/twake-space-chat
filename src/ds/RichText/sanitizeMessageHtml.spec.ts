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
})
