import { isInCodeBlock } from './isInCodeBlock'

describe('isInCodeBlock', () => {
  it('is true between an opening ``` and its closing one', () => {
    const text = 'look\n```\nconst a = 1'
    expect(isInCodeBlock(text, text.length)).toBe(true)
    expect(isInCodeBlock(`${text}\n\`\`\``, text.length + 4)).toBe(false)
    expect(isInCodeBlock('plain', 5)).toBe(false)
  })
})
