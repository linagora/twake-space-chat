import { toPreviewText } from './roomPreview'

describe('toPreviewText', () => {
  it('puts the text on one line', () => {
    expect(toPreviewText('  hello\n\nhow   are\tyou ')).toBe(
      'hello how are you'
    )
  })

  it('cuts a long text short, never inside an emoji', () => {
    expect(toPreviewText('a'.repeat(5000))).toHaveLength(200)
    expect(toPreviewText(`${'a'.repeat(199)}😀`)).toBe('a'.repeat(199))
  })
})
