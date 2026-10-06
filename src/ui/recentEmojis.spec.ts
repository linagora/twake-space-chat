import { quickReactions } from './recentEmojis'

describe('quickReactions', () => {
  it('offers the recent reactions first, then the defaults, once each', () => {
    expect(quickReactions(['🎉', '👍'], ['👍', '❤️', '😂'], 3)).toEqual([
      '🎉',
      '👍',
      '❤️'
    ])
    expect(quickReactions([], ['👍', '❤️', '😂'], 3)).toEqual([
      '👍',
      '❤️',
      '😂'
    ])
  })
})
