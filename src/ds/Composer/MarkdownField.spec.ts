import { markdownHtml } from './MarkdownField'

describe('markdownHtml', () => {
  it('draws inline code as a chip, its backticks kept for the offsets', () => {
    expect(markdownHtml('see `a<b` now')).toBe(
      'see <span data-tick="">`</span><code>a&lt;b</code><span data-tick="">`</span> now'
    )
  })

  it('leaves fences and code across lines as text', () => {
    expect(markdownHtml('```js')).toBe('```js')
    expect(markdownHtml('`a\nb`')).toBe('`a\nb`')
  })

  it('draws empty code as an empty chip, as the code button opens it', () => {
    expect(markdownHtml('a `` b')).toBe(
      'a <span data-tick="">`</span><code></code><span data-tick="">`</span> b'
    )
  })

  it('ends an empty last line with a break, so that it shows', () => {
    expect(markdownHtml('')).toBe('<br>')
    expect(markdownHtml('hi\n')).toBe('hi\n<br>')
  })
})
