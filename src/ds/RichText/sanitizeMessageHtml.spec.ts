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
})
