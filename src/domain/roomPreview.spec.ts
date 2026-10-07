import { toPreviewText } from './roomPreview'

describe('toPreviewText', () => {
  it('keeps the lines, folds the spaces and the blank lines', () => {
    expect(toPreviewText('  hello\n\nhow   are\tyou ')).toBe(
      'hello\nhow are you'
    )
  })

  it('cuts a long text short, never inside an emoji', () => {
    expect(toPreviewText('a'.repeat(5000))).toHaveLength(200)
    expect(toPreviewText(`${'a'.repeat(199)}😀`)).toBe('a'.repeat(199))
  })
})
