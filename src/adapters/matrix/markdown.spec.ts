import { markdownToHtml } from './markdown'

describe('markdownToHtml', () => {
  it('leaves a plain text alone', () => {
    expect(markdownToHtml('Hello, how are you?\nFine')).toBeNull()
    expect(markdownToHtml('snake_case_name and 2 * 3 * 4')).toBeNull()
  })

  it('formats bold, italic, struck text and code', () => {
    expect(markdownToHtml('**bold** *it* _it_ ~~old~~ `a < b`')).toBe(
      '<strong>bold</strong> <em>it</em> <em>it</em> <del>old</del> <code>a &lt; b</code>'
    )
  })

  it('keeps code as typed, Markdown and tags included', () => {
    expect(markdownToHtml('```\n**not bold** <b>\n```')).toBe(
      '<pre><code>**not bold** &lt;b&gt;</code></pre>'
    )
  })

  it('links web addresses only', () => {
    expect(markdownToHtml('[doc](https://twake.app/a)')).toBe(
      '<a href="https://twake.app/a">doc</a>'
    )
    expect(markdownToHtml('[x](javascript:alert(1))')).toBeNull()
  })

  it('makes quotes and lists, then the text after them', () => {
    expect(markdownToHtml('> said\n> twice\n- one\n- two\n1. first\nend')).toBe(
      '<blockquote>said<br>twice</blockquote><ul><li>one</li><li>two</li></ul><ol><li>first</li></ol>end'
    )
  })

  it('never lets a tag typed through', () => {
    expect(markdownToHtml('**<img src=x onerror=alert(1)>**')).toBe(
      '<strong>&lt;img src=x onerror=alert(1)&gt;</strong>'
    )
  })
})
