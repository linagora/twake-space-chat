import { findEmojiQuery, matchEmojis } from './emojiShortcode'

describe('matchEmojis', () => {
  it('puts the names that start with the query before those that hold it', () => {
    const shortcodes = matchEmojis('smi').map(each => each.shortcode)
    expect(shortcodes.slice(0, 2)).toEqual(['smiley', 'smile'])
    expect(shortcodes).toContain('sweat_smile')
    expect(shortcodes.indexOf('sweat_smile')).toBeGreaterThan(1)
    expect(matchEmojis('smile')[0]).toEqual({
      shortcode: 'smile',
      emoji: '😄'
    })
  })

  it('ignores the case and offers 8 at most', () => {
    expect(matchEmojis('SMILE')[0]?.emoji).toBe('😄')
    expect(matchEmojis('e').length).toBe(8)
  })

  it('offers nothing for an unknown name or an empty query', () => {
    expect(matchEmojis('zzz')).toEqual([])
    expect(matchEmojis('')).toEqual([])
  })
})

describe('findEmojiQuery', () => {
  it('finds « :sm » at the start or after a space', () => {
    expect(findEmojiQuery(':sm', 3)).toEqual({ start: 0, query: 'sm' })
    expect(findEmojiQuery('hi :smi there', 7)).toEqual({
      start: 3,
      query: 'smi'
    })
  })

  it('offers nothing for a time, a link, a lone « : » or a digit', () => {
    expect(findEmojiQuery('at 12:30', 8)).toBeNull()
    expect(findEmojiQuery('see http://x', 12)).toBeNull()
    expect(findEmojiQuery('hi :', 4)).toBeNull()
    expect(findEmojiQuery(':1', 2)).toBeNull()
    expect(findEmojiQuery(':sm ', 4)).toBeNull()
  })
})
