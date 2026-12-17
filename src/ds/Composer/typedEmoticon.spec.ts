import { typedEmoticon, withTrailingEmoticon } from './typedEmoticon'

describe('typedEmoticon', () => {
  it('turns an emoticon into its emoji when a space is typed after it', () => {
    expect(typedEmoticon('ok :D', 'ok :D ', 6, false)).toEqual({
      text: 'ok 😄 ',
      caret: 6
    })
  })

  it('leaves an emoticon inside an open inline code', () => {
    expect(typedEmoticon('`a :D', '`a :D ', 6, false)).toBeNull()
  })

  it('replaces an emoticon after an inline code that is closed', () => {
    expect(typedEmoticon('`a` :D', '`a` :D ', 7, false)?.text).toBe('`a` 😄 ')
  })

  it('takes a backtick of the line before as no open inline code', () => {
    expect(typedEmoticon('`a\n:D', '`a\n:D ', 6, false)?.text).toBe('`a\n😄 ')
  })

  it('does nothing on a deletion', () => {
    expect(typedEmoticon('ok :D ', 'ok :D', 5, false)).toBeNull()
  })

  it('does nothing when a letter, not a space, follows the emoticon', () => {
    expect(typedEmoticon('ok :D', 'ok :Dx', 6, false)).toBeNull()
  })

  it('does nothing when the text did not change', () => {
    expect(typedEmoticon('ok :D ', 'ok :D ', 6, false)).toBeNull()
  })

  it('does nothing when the text before the caret was rewritten, not typed into', () => {
    expect(typedEmoticon('ok :D!', 'ok :D x?', 6, false)).toBeNull()
  })

  it('does nothing on a paste', () => {
    expect(typedEmoticon('ok ', 'ok :D ', 6, true)).toBeNull()
  })
})

describe('withTrailingEmoticon', () => {
  it('turns the emoticon that ends the message into its emoji', () => {
    expect(withTrailingEmoticon('ok :D')).toBe('ok 😄')
  })

  it('leaves an emoticon inside an open inline code', () => {
    expect(withTrailingEmoticon('`a :D')).toBe('`a :D')
  })
})
