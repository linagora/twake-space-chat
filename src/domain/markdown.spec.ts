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

describe('markdownToHtml, nested lists', () => {
  it('nests an indented list inside the item above it (the reported message)', () => {
    expect(
      markdownToHtml(
        '- "*Question one*"\n  - answer one\n- "*Question two*"\n  - answer two'
      )
    ).toBe(
      '<ul><li>&quot;<em>Question one</em>&quot;<ul><li>answer one</li></ul></li>' +
        '<li>&quot;<em>Question two</em>&quot;<ul><li>answer two</li></ul></li></ul>'
    )
  })

  it.each([
    ['two spaces', '  '],
    ['three spaces', '   '],
    ['four spaces', '    '],
    ['a tab', '\t']
  ])('reads %s as one level', (_name, indent) => {
    expect(markdownToHtml(`- a\n${indent}- b`)).toBe(
      '<ul><li>a<ul><li>b</li></ul></li></ul>'
    )
  })

  it('goes down several levels, and back to the outer list without cutting it', () => {
    expect(markdownToHtml('- a\n  - b\n    - c\n- d\n  - e\n- f')).toBe(
      '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li>' +
        '<li>d<ul><li>e</li></ul></li><li>f</li></ul>'
    )
    expect(markdownToHtml('- a\n    - b\n        - c\n- d')).toBe(
      '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>'
    )
  })

  it('puts a second item at the same indentation beside the first, in the same nested list', () => {
    expect(markdownToHtml('- a\n  - b\n  - c')).toBe(
      '<ul><li>a<ul><li>b</li><li>c</li></ul></li></ul>'
    )
  })

  it('puts bullets inside numbers and numbers inside bullets', () => {
    expect(markdownToHtml('1. one\n   - x\n   - y\n2. two')).toBe(
      '<ol><li>one<ul><li>x</li><li>y</li></ul></li><li>two</li></ol>'
    )
    expect(markdownToHtml('- one\n  1. x\n  2) y\n- two')).toBe(
      '<ul><li>one<ol><li>x</li><li>y</li></ol></li><li>two</li></ul>'
    )
  })

  it('formats the marks of a nested item, never lets a tag through', () => {
    expect(
      markdownToHtml('- a\n  - **b** `c < d`\n  - <img src=x onerror=alert(1)>')
    ).toBe(
      '<ul><li>a<ul><li><strong>b</strong> <code>c &lt; d</code></li>' +
        '<li>&lt;img src=x onerror=alert(1)&gt;</li></ul></li></ul>'
    )
  })

  it('continues the item with an indented line that has no marker, after a <br>', () => {
    expect(markdownToHtml('- a\n  more of a\n- b')).toBe(
      '<ul><li>a<br>more of a</li><li>b</li></ul>'
    )
    expect(markdownToHtml('- a\n  - b\n    more of **b**\n- c')).toBe(
      '<ul><li>a<ul><li>b<br>more of <strong>b</strong></li></ul></li><li>c</li></ul>'
    )
  })

  it('makes a list of an indented line that starts with a marker and follows no item', () => {
    expect(markdownToHtml('  - a\n  - b')).toBe('<ul><li>a</li><li>b</li></ul>')
    expect(markdownToHtml('text\n  - a')).toBe('text<ul><li>a</li></ul>')
  })

  it('leaves an indented line that follows no list item as it is today', () => {
    expect(markdownToHtml('  hello')).toBeNull()
    expect(markdownToHtml('text\n    indented')).toBeNull()
    expect(markdownToHtml('> q\n  more')).toBe(
      '<blockquote>q</blockquote>  more'
    )
  })

  it('keeps flat lists, and text after a nested list, as they are', () => {
    expect(markdownToHtml('- a\n- b\n1. c')).toBe(
      '<ul><li>a</li><li>b</li></ul><ol><li>c</li></ol>'
    )
    expect(markdownToHtml('- a\n  - b\nend')).toBe(
      '<ul><li>a<ul><li>b</li></ul></li></ul>end'
    )
  })

  it('counts a tab as 4 columns, then the spaces after it', () => {
    expect(markdownToHtml('- a\n\t- b\n      - c')).toBe(
      '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul>'
    )
    expect(markdownToHtml('- a\n\t- b\n     - c')).toBe(
      '<ul><li>a<ul><li>b</li><li>c</li></ul></li></ul>'
    )
  })

  it('makes one list of two items when the first line is more indented than the next', () => {
    expect(markdownToHtml('    - a\n- b')).toBe('<ul><li>a</li><li>b</li></ul>')
  })

  it('keeps an item one space deeper beside the one above', () => {
    expect(markdownToHtml('- a\n - b')).toBe('<ul><li>a</li><li>b</li></ul>')
  })

  it('opens a second list in the same item when the marker kind changes in a nested level', () => {
    expect(markdownToHtml('- a\n  - b\n  1. c')).toBe(
      '<ul><li>a<ul><li>b</li></ul><ol><li>c</li></ol></li></ul>'
    )
  })

  it('takes a marker after a marker as the text of the item', () => {
    expect(markdownToHtml('- 1. x')).toBe('<ul><li>1. x</li></ul>')
  })

  it('keeps a code fence between two lists a code block', () => {
    expect(markdownToHtml('- a\n```\ncode\n```\n  - b')).toBe(
      '<ul><li>a</li></ul><pre><code>code</code></pre><ul><li>b</li></ul>'
    )
  })

  it('does not throw, nor nest past 100 levels, on a hostile message of growing indents', () => {
    const text = Array.from(
      { length: 5000 },
      (_, depth) => `${' '.repeat(depth + 1)}- item ${String(depth)}`
    ).join('\n')
    const start = performance.now()
    // a throw fails the test here
    const html = markdownToHtml(text)
    expect(performance.now() - start).toBeLessThan(1000)
    let depth = 0
    let deepest = 0
    for (const tag of (html ?? '').match(/<\/?[uo]l>/g) ?? []) {
      depth += tag.startsWith('</') ? -1 : 1
      deepest = Math.max(deepest, depth)
    }
    expect(deepest).toBeGreaterThan(1)
    expect(deepest).toBeLessThanOrEqual(100)
    expect(depth).toBe(0)
  })

  it('does not throw on one huge indentation', () => {
    expect(() => markdownToHtml(`${' '.repeat(200000)}- a`)).not.toThrow()
  })

  it('keeps the number a numbered list starts at', () => {
    expect(markdownToHtml('5. a\n6. b')).toBe(
      '<ol start="5"><li>a</li><li>b</li></ol>'
    )
  })

  it('leaves a numbered list that starts at 1 without a start', () => {
    expect(markdownToHtml('1. a\n2. b')).toBe(
      '<ol><li>a</li><li>b</li></ol>'
    )
  })
})
