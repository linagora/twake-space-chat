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

  it('underlines what the toolbar wraps in <u>, nothing else', () => {
    expect(markdownToHtml('<u>under</u> <b>x</b>')).toBe(
      '<u>under</u> &lt;b&gt;x&lt;/b&gt;'
    )
  })

  it('keeps the indentation of a code block with a language', () => {
    expect(markdownToHtml('```python\ndef f():\n    return 1\n```')).toBe(
      '<pre><code>def f():\n    return 1</code></pre>'
    )
  })

  it('keeps code as typed, Markdown and tags included', () => {
    expect(markdownToHtml('```\n**not bold** <b>\n```')).toBe(
      '<pre><code>**not bold** &lt;b&gt;</code></pre>'
    )
  })

  it('makes a code block of fences typed on one line, as Slack does', () => {
    expect(markdownToHtml('```wdwdw```')).toBe('<pre><code>wdwdw</code></pre>')
  })

  it('makes a code block of fences glued to text across lines', () => {
    expect(markdownToHtml('```a\nb```')).toBe('<pre><code>a\nb</code></pre>')
  })

  it('keeps the text around a code block typed on one line', () => {
    expect(markdownToHtml('before\n```x```\nafter')).toBe(
      'before<pre><code>x</code></pre>after'
    )
  })

  it('escapes a tag inside a code block typed on one line', () => {
    expect(markdownToHtml('```<b>```')).toBe(
      '<pre><code>&lt;b&gt;</code></pre>'
    )
  })

  it('makes two code blocks of two lines fenced on their own', () => {
    expect(markdownToHtml('```a```\n```b```')).toBe(
      '<pre><code>a</code></pre><pre><code>b</code></pre>'
    )
  })

  it('keeps the text after a one-line code block out of a later fence', () => {
    expect(markdownToHtml('```wdwdw```\nsome text\n```')).toBe(
      '<pre><code>wdwdw</code></pre>some text<br>```'
    )
  })

  it('never closes a bare opening fence on a fence glued to text', () => {
    expect(markdownToHtml('```\n**important**\nwrite ```')).toBe(
      '```<br><strong>important</strong><br>write ```'
    )
  })

  it('leaves fences with nothing between them as plain text', () => {
    expect(markdownToHtml('``````')).toBeNull()
  })

  it('drops the language of a code block on lines of its own', () => {
    expect(markdownToHtml('```js\ncode\n```')).toBe(
      '<pre><code>code</code></pre>'
    )
  })

  it('keeps a single backtick pair as inline code', () => {
    expect(markdownToHtml('`x`')).toBe('<code>x</code>')
  })

  it('leaves fences that never close as plain text', () => {
    expect(markdownToHtml('```')).toBeNull()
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
