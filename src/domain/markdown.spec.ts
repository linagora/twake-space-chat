import { escapeHtml, markdownToHtml } from './markdown'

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

  it('makes a heading of a line starting with one to six #, by its level', () => {
    expect(markdownToHtml('# Title')).toBe('<h1>Title</h1>')
    expect(markdownToHtml('## Title')).toBe('<h2>Title</h2>')
    expect(markdownToHtml('### Title')).toBe('<h3>Title</h3>')
    expect(markdownToHtml('#### Title')).toBe('<h4>Title</h4>')
    expect(markdownToHtml('##### Title')).toBe('<h5>Title</h5>')
    expect(markdownToHtml('###### Title')).toBe('<h6>Title</h6>')
  })

  it('takes any number of spaces between the # and the text of a heading', () => {
    expect(markdownToHtml('##   Title')).toBe('<h2>Title</h2>')
  })

  it('formats bold, italic and code inside a heading', () => {
    expect(markdownToHtml('## **Bold** title')).toBe(
      '<h2><strong>Bold</strong> title</h2>'
    )
    expect(markdownToHtml('### *it* and `a < b`')).toBe(
      '<h3><em>it</em> and <code>a &lt; b</code></h3>'
    )
  })

  it('never lets a tag typed through a heading', () => {
    expect(markdownToHtml('# <img src=x onerror=alert(1)>')).toBe(
      '<h1>&lt;img src=x onerror=alert(1)&gt;</h1>'
    )
  })

  it('makes one heading per heading line', () => {
    expect(markdownToHtml('## One\n### Two')).toBe('<h2>One</h2><h3>Two</h3>')
    expect(markdownToHtml('# One\n# Two')).toBe('<h1>One</h1><h1>Two</h1>')
  })

  it('puts no line break between a heading and the text or list around it', () => {
    expect(markdownToHtml('intro\n## Title\ntext')).toBe(
      'intro<h2>Title</h2>text'
    )
    expect(markdownToHtml('## Title\n- one\n- two')).toBe(
      '<h2>Title</h2><ul><li>one</li><li>two</li></ul>'
    )
    expect(markdownToHtml('> said\n# Title')).toBe(
      '<blockquote>said</blockquote><h1>Title</h1>'
    )
  })

  it('treats an empty line beside a heading as beside a list', () => {
    // Today: 'intro\n\n- one\n\nend' is 'intro<br><ul><li>one</li></ul><br>end'
    // and two lists an empty line apart have nothing between them.
    expect(markdownToHtml('intro\n\n## Title\n\nend')).toBe(
      'intro<br><h2>Title</h2><br>end'
    )
    expect(markdownToHtml('## Title\n\n### Sub\n- one')).toBe(
      '<h2>Title</h2><h3>Sub</h3><ul><li>one</li></ul>'
    )
  })

  it('formats a release note: headings, a list, then a signature', () => {
    expect(
      markdownToHtml(
        '## Twake Chat 0.17.1: new on 21 November\n\n### Fixed\n- One\n- Two\n\n— CoolClaude'
      )
    ).toBe(
      '<h2>Twake Chat 0.17.1: new on 21 November</h2><h3>Fixed</h3>' +
        '<ul><li>One</li><li>Two</li></ul><br>— CoolClaude'
    )
  })

  it('leaves a # glued to a word alone: a room, not a heading', () => {
    expect(markdownToHtml('#general')).toBeNull()
    expect(markdownToHtml('see\n#general for more')).toBeNull()
    expect(markdownToHtml('#general **now**')).toBe(
      '#general <strong>now</strong>'
    )
  })

  it('leaves # with no text after them alone', () => {
    expect(markdownToHtml('##')).toBeNull()
    expect(markdownToHtml('## ')).toBeNull()
  })

  it('leaves seven # or more alone', () => {
    expect(markdownToHtml('####### Title')).toBeNull()
    expect(markdownToHtml('######## Title')).toBeNull()
  })

  it('leaves a # that does not start the line alone', () => {
    expect(markdownToHtml('issue # 12 is open')).toBeNull()
    expect(markdownToHtml('see ## Title')).toBeNull()
    expect(markdownToHtml(' # Title')).toBeNull()
  })

  it('keeps a # line of a code block as code', () => {
    expect(markdownToHtml('```\n# install\nnpm ci\n```')).toBe(
      '<pre><code># install\nnpm ci</code></pre>'
    )
  })

  it('never lets a tag typed through', () => {
    expect(markdownToHtml('**<img src=x onerror=alert(1)>**')).toBe(
      '<strong>&lt;img src=x onerror=alert(1)&gt;</strong>'
    )
  })
})

describe('escapeHtml', () => {
  it('escapes what would start a tag or an entity', () => {
    expect(escapeHtml('a < b && c > d')).toBe('a &lt; b &amp;&amp; c &gt; d')
  })
})
