import {
  buildShortcodeTable,
  findEmojiQuery,
  matchEmojis
} from './emojiShortcode'

describe('matchEmojis', () => {
  it('leaves the slots of the emojis the device cannot draw to the next ones', () => {
    const all = matchEmojis('e')
    const kept = matchEmojis('e', emoji => emoji !== all[0]?.emoji)
    expect(kept).toHaveLength(8)
    expect(kept.map(each => each.emoji)).not.toContain(all[0]?.emoji)
  })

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

/*
 * Need of 2026-11-25 (Clément): every emoji of the picker is reachable by
 * « :name » in the composer; `:clown` finds 🤡. The names come from the
 * shortcode sets of emojibase-data (keys are hexcodes), after the names
 * written by hand, which keep the rank of the favourites.
 */
describe('buildShortcodeTable', () => {
  const CLOWN = { hexcode: '1F921', unicode: '🤡' }
  const THUMBS_UP = { hexcode: '1F44D', unicode: '👍' }
  const GITHUB = { '1F921': 'clown_face', '1F44D': ['+1', 'thumbsup'] }
  const EMOJIBASE = { '1F921': ['clown', 'clown_face'], '1F44D': 'thumbs_up' }

  it('keeps the names written by hand first, then each emoji in order with the names of each source in turn', () => {
    const favourites = buildShortcodeTable([])
    const table = buildShortcodeTable([CLOWN, THUMBS_UP], GITHUB, EMOJIBASE)

    expect(favourites.length).toBeGreaterThan(0)
    expect(table.slice(0, favourites.length)).toEqual(favourites)
    expect(table.slice(favourites.length)).toEqual([
      ['clown_face', '🤡'],
      ['clown', '🤡'],
      ['+1', '👍'],
      ['thumbs_up', '👍']
    ])
  })

  it('never lists a name twice', () => {
    const table = buildShortcodeTable([CLOWN, THUMBS_UP], GITHUB, EMOJIBASE)
    const names = table.map(([shortcode]) => shortcode)

    expect(new Set(names).size).toBe(names.length)
  })

  it('adds nothing for an emoji no source names', () => {
    const favourites = buildShortcodeTable([])

    expect(buildShortcodeTable([CLOWN], {}, {})).toEqual(favourites)
  })

  it('makes :clown find 🤡', () => {
    const table = buildShortcodeTable([CLOWN], GITHUB, EMOJIBASE)

    expect(matchEmojis('clown')).toEqual([])
    expect(matchEmojis('clown', undefined, table)[0]).toEqual({
      shortcode: 'clown',
      emoji: '🤡'
    })
  })
})

describe('matchEmojis with a table', () => {
  it('offers each emoji once, under its best ranked name', () => {
    const table = [
      ['thumbsup', '👍'],
      ['thumbs_up', '👍'],
      ['up', '🆙'],
      ['sad_clown', '🤡'],
      ['clown', '🤡']
    ] as const

    expect(matchEmojis('up', undefined, table)).toEqual([
      { shortcode: 'up', emoji: '🆙' },
      { shortcode: 'thumbsup', emoji: '👍' }
    ])
    expect(matchEmojis('clown', undefined, table)).toEqual([
      { shortcode: 'clown', emoji: '🤡' }
    ])
  })

  it('still offers 8 at most and leaves the slots of refused emojis to the next', () => {
    const table = Array.from(
      { length: 12 },
      (_, index) =>
        [
          `face_${String(index)}`,
          String.fromCodePoint(0x1f600 + index)
        ] as const
    )

    expect(matchEmojis('face', undefined, table)).toHaveLength(8)
    expect(
      matchEmojis('face', emoji => emoji !== '😀', table).map(
        each => each.emoji
      )
    ).toEqual(table.slice(1, 9).map(([, emoji]) => emoji))
  })
})
