import {
  firstPreviewLine,
  parseInlineMarkdown,
  toPlainText
} from '@/ds/InlineMarkdown/parseInlineMarkdown'

describe('parseInlineMarkdown', () => {
  it('reads the marks of a bot command list', () => {
    expect(
      parseInlineMarkdown('📖 **Hermes Commands** `/start` -- Acknowledge')
    ).toEqual([
      { text: '📖 ' },
      { text: 'Hermes Commands', bold: true },
      { text: ' ' },
      { text: '/start', code: true },
      { text: ' -- Acknowledge' }
    ])
  })

  it('keeps the label of a link, nests marks, and leaves snake_case alone', () => {
    expect(
      parseInlineMarkdown('see [the doc](https://x.test) **_now_** a_b_c')
    ).toEqual([
      { text: 'see ' },
      { text: 'the doc' },
      { text: ' ' },
      { text: 'now', bold: true, italic: true },
      { text: ' a_b_c' }
    ])
  })

  it('keeps the lines, without fences, quotes, bullets or blank lines', () => {
    expect(
      parseInlineMarkdown(
        '> quoted\n\n- item\n```\ncode()\n```\n~~old~~ <u>u</u>'
      )
    ).toEqual([
      { text: 'quoted\nitem\ncode()\n' },
      { text: 'old', strike: true },
      { text: ' ' },
      { text: 'u', underline: true }
    ])
  })
})

describe('firstPreviewLine', () => {
  it('skips the fence of a code block', () => {
    expect(firstPreviewLine('```\nalpha\nbeta\n```')).toBe('alpha')
    expect(firstPreviewLine('```js\nlet a\n```')).toBe('let a')
    expect(firstPreviewLine('hello\nworld')).toBe('hello')
  })
})

describe('toPlainText', () => {
  it('takes the signs off, keeps the lines', () => {
    expect(toPlainText('**_bolditalic_**\nsecond')).toBe('bolditalic\nsecond')
  })
})

describe('a long message (issue #1162)', () => {
  it('keeps the text after a long hostile run of openers, in a bounded time', () => {
    const text = `${'**a '.repeat(20000)}\n**end**`
    const start = performance.now()
    const plain = toPlainText(text)
    expect(performance.now() - start).toBeLessThan(200)
    // marks past the scanning cap may stay plain, the text is never dropped
    expect(plain.endsWith('end**')).toBe(true)
  })
})

describe('a hostile message of unclosed openers', () => {
  it.each(['**a ', '__a ', '~~a ', '<u>a '])(
    'is parsed in a bounded time for %j repeated',
    opener => {
      const text = opener.repeat(16000)
      const start = performance.now()
      parseInlineMarkdown(text)
      expect(performance.now() - start).toBeLessThan(200)
    }
  )

  it('keeps the marks of a normal short text', () => {
    expect(parseInlineMarkdown('a **b** ~~c~~ <u>d</u>')).toEqual([
      { text: 'a ' },
      { text: 'b', bold: true },
      { text: ' ' },
      { text: 'c', strike: true },
      { text: ' ' },
      { text: 'd', underline: true }
    ])
  })

  it('keeps the whole text of a long message, with a bounded scan', () => {
    const text = 'word '.repeat(16000).trim()
    const start = performance.now()
    const plain = toPlainText(text)
    expect(performance.now() - start).toBeLessThan(200)
    expect(plain).toBe(text)
  })
})

describe('a preview of nested lists', () => {
  it('takes the marker off an indented item, spaces or tab, bullet or number', () => {
    expect(toPlainText('- a\n  - b\n\t1. c\n    * d\n   2) e')).toBe(
      'a\nb\nc\nd\ne'
    )
  })

  it('keeps the marks of an indented item', () => {
    expect(parseInlineMarkdown('- a\n  - **b**')).toEqual([
      { text: 'a\n' },
      { text: 'b', bold: true }
    ])
  })

  it('keeps an indented line without a marker as its text', () => {
    expect(toPlainText('- a\n  more of a')).toBe('a\nmore of a')
  })
})
