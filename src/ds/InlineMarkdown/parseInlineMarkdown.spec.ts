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
