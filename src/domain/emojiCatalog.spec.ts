import { buildEmojiCatalog } from './emojiCatalog'

const catalog = buildEmojiCatalog([
  { unicode: '😀', label: 'sourire', tags: ['visage'], group: 0 },
  { unicode: '🥐', label: 'croissant', tags: ['pain'], group: 4 },
  { unicode: '🍫', label: 'éclair', tags: ['dessert', 'pain'], group: 4 },
  { unicode: '🏻', label: 'peau claire', group: undefined }
])

describe('emoji catalog', () => {
  it('sorts the emojis in groups and leaves the components out', () => {
    expect(catalog.groups.find(g => g.id === 'smileys')?.emojis).toEqual(['😀'])
    expect(catalog.groups.find(g => g.id === 'food')?.emojis).toEqual([
      '🥐',
      '🍫'
    ])
    expect(catalog.groups.flatMap(g => g.emojis)).not.toContain('🏻')
  })

  it('finds by name or tag, without caring for case or accents', () => {
    expect(catalog.search('ECLAIR')).toEqual(['🍫'])
    expect(catalog.search('eclair')).toEqual(['🍫'])
    expect(catalog.search('visage')).toEqual(['😀'])
  })

  it('wants every word, and puts the name that starts with the query first', () => {
    expect(catalog.search('pain dessert')).toEqual(['🍫'])
    expect(catalog.search('cro')).toEqual(['🥐'])
    expect(catalog.search('pain')).toEqual(['🥐', '🍫'])
    expect(catalog.search('  ')).toEqual([])
  })

  it('says the name of an emoji', () => {
    expect(catalog.nameOf('🥐')).toBe('croissant')
    expect(catalog.nameOf('x')).toBeUndefined()
  })
})
