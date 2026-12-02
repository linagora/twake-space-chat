/** @jest-environment jsdom */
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

// The names picked while writing, marked as they will be linked once sent;
// the rule of what is a name is the caller's pattern (one group)
describe('markdownHtml with the names picked', () => {
  const names = (...picked: string[]): RegExp =>
    new RegExp(`(${picked.join('|')})`, 'gu')
  // What the field shows: its text, and the text of each mark
  const drawn = (html: string): { text: string; marks: string[] } => {
    const field = document.createElement('div')
    field.innerHTML = html
    return {
      text: field.textContent,
      marks: [...field.querySelectorAll('[data-mention]')].map(
        mark => mark.textContent
      )
    }
  }

  it('marks each name in the text, every time it is there', () => {
    expect(markdownHtml('hi Ada and Ada', names('Ada'))).toBe(
      'hi <span data-mention="@">Ada</span> and <span data-mention="@">Ada</span>'
    )
  })

  it('never marks a name inside inline code, and marks it beside the code', () => {
    expect(drawn(markdownHtml('`Ada` Ada', names('Ada')))).toEqual({
      text: '`Ada` Ada',
      marks: ['Ada']
    })
  })

  it('keeps the text as typed, a name holding « < » or « & » too', () => {
    const typed = 'see A<b & Tom & Jerry now\n'
    expect(drawn(markdownHtml(typed, names('A<b', 'Tom & Jerry')))).toEqual({
      text: typed,
      marks: ['A<b', 'Tom & Jerry']
    })
  })

  it('draws the same marks each time it draws the same text', () => {
    const pattern = names('Ada')
    const first = markdownHtml('Ada, Ada', pattern)
    expect(markdownHtml('Ada, Ada', pattern)).toBe(first)
    expect(drawn(first).marks).toEqual(['Ada', 'Ada'])
  })
})
