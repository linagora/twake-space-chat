/** @jest-environment jsdom */
import { quickReactions, readRecentEmojis, rememberEmoji } from './recentEmojis'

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

  it('counts « 👍 » and « 👍\uFE0F » as one, the recent spelling first', () => {
    expect(quickReactions(['👍\uFE0F'], ['👍', '❤️', '😂'], 3)).toEqual([
      '👍\uFE0F',
      '❤️',
      '😂'
    ])
  })
})

describe('rememberEmoji', () => {
  it('keeps one spelling of an emoji, the last picked', () => {
    localStorage.clear()
    rememberEmoji('👍')
    rememberEmoji('🎉')
    rememberEmoji('👍\uFE0F')

    expect(readRecentEmojis()).toEqual(['👍\uFE0F', '🎉'])
  })
})
