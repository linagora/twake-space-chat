import {
  closeCodeBlock,
  openCodeBlock,
  parseSegments,
  serializeSegments,
  type Segment
} from './segments'

const text = (value: string): Segment => ({ kind: 'text', value })
const code = (value: string): Segment => ({ kind: 'code', value })

describe('parseSegments and serializeSegments', () => {
  it.each([
    ['plain text', 'hello\nworld', [text('hello\nworld')]],
    [
      'a block in the middle',
      'look:\n```\nconst a = 1\n  return a\n```\nok?',
      [text('look:'), code('const a = 1\n  return a'), text('ok?')]
    ],
    ['a block alone', '```\nx\n```', [text(''), code('x'), text('')]],
    [
      'two blocks',
      '```\na\n```\nthen\n```\nb\n```',
      [text(''), code('a'), text('then'), code('b'), text('')]
    ]
  ])('round-trips %s', (_name, markdown, segments) => {
    expect(parseSegments(markdown)).toEqual(segments)
    expect(serializeSegments(segments)).toBe(markdown)
  })

  it('leaves an unclosed fence as text', () => {
    expect(parseSegments('```\nnot closed')).toEqual([text('```\nnot closed')])
  })

  it('reads a block with a language, and leaves an empty card out', () => {
    expect(parseSegments('```python\nprint(1)\n```')).toEqual([
      text(''),
      code('print(1)'),
      text('')
    ])
    expect(serializeSegments([text('hi'), code(''), text('')])).toBe('hi')
  })
})

describe('openCodeBlock and closeCodeBlock', () => {
  it('turns the selection into a card, and back into text', () => {
    const opened = openCodeBlock([text('see\nx = 1\nbye')], 0, 4, 9, 'x = 1')
    expect(opened).toEqual([text('see'), code('x = 1'), text('bye')])
    expect(serializeSegments(opened)).toBe('see\n```\nx = 1\n```\nbye')

    expect(closeCodeBlock(opened, 1)).toEqual({
      segments: [text('see\nx = 1\nbye')],
      caret: 4
    })
  })

  it('takes off the fence typed before the card', () => {
    // « ``` » then Enter at the end of a line
    expect(openCodeBlock([text('hi\n```')], 0, 3, 6, '')).toEqual([
      text('hi'),
      code(''),
      text('')
    ])
  })
})
