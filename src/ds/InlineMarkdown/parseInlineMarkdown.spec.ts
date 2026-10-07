import { parseInlineMarkdown } from './parseInlineMarkdown'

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

  it('puts a block on one line, without fences, quotes or bullets', () => {
    expect(
      parseInlineMarkdown(
        '> quoted\n- item\n```\ncode()\n```\n~~old~~ <u>u</u>'
      )
    ).toEqual([
      { text: 'quoted item code() ' },
      { text: 'old', strike: true },
      { text: ' ' },
      { text: 'u', underline: true }
    ])
  })
})
