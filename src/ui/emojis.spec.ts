import { type EmojiCatalog } from '@/domain/emojiCatalog'

/*
 * Need of 2026-11-22: the idle prefetch asks for the emoji names early. A
 * load that failed then (network down) is tried again the next time the names
 * are asked; a load that succeeded is fetched once.
 */
const FRENCH = 'emojibase-data/fr/compact.json'
const GRINNING = { unicode: '😀', label: 'visage rieur', group: 0 }

/** The French names, whose first `failures` fetches fail. */
const loaderWith = async (
  failures: number
): Promise<{
  load: (lang: string) => Promise<EmojiCatalog>
  fetches: () => number
}> => {
  let fetches = 0
  jest.resetModules()
  jest.doMock(FRENCH, () => {
    fetches += 1
    if (fetches <= failures) throw new Error('network down')
    return [GRINNING]
  })
  const { loadEmojiCatalog } = await import('./emojis')
  return { load: loadEmojiCatalog, fetches: () => fetches }
}

afterEach(() => {
  jest.dontMock(FRENCH)
})

test('emoji names that failed to load are fetched again the next time they are asked', async () => {
  const { load } = await loaderWith(1)
  await expect(load('fr')).rejects.toThrow('network down')

  const catalog = await load('fr')

  expect(catalog.nameOf('😀')).toBe('visage rieur')
})

test('emoji names that loaded are fetched once', async () => {
  const { load, fetches } = await loaderWith(0)

  const first = await load('fr')
  const second = await load('fr-FR')

  // The same catalogue, not one built again from a second fetch
  expect(second).toBe(first)
  expect(second.nameOf('😀')).toBe('visage rieur')
  expect(fetches()).toBe(1)
})

test('emoji names asked twice before they arrive are fetched once', async () => {
  const { load, fetches } = await loaderWith(0)

  const [first, second] = await Promise.all([load('fr'), load('fr')])

  expect(second).toBe(first)
  expect(fetches()).toBe(1)
})

/*
 * Need of 2026-11-25 (Clément): every emoji the picker offers is also found
 * by « :name » in the composer; `:clown` offers 🤡. The device draws every
 * emoji here: jsdom has no canvas to test it.
 */
describe('emoji names typed after « : »', () => {
  const allNames = async (): Promise<{
    suggest: (query: string) => { label: string; avatar?: unknown }[]
    pickerEmojis: string[]
    namesOf: (emoji: string) => string[]
  }> => {
    jest.resetModules()
    jest.doMock('./emojiSupport', () => ({ isDrawable: () => true }))
    const { emojiSuggestions, loadShortcodes, loadEmojiCatalog } =
      await import('./emojis')
    await loadShortcodes()
    const catalog = await loadEmojiCatalog('en')
    const compact = (await import('emojibase-data/en/compact.json'))
      .default as { hexcode: string; unicode: string }[]
    const sources = [
      (await import('emojibase-data/en/shortcodes/github.json')).default,
      (await import('emojibase-data/en/shortcodes/emojibase.json')).default
    ] as Record<string, string | string[]>[]
    const hexOf = new Map(compact.map(each => [each.unicode, each.hexcode]))
    return {
      suggest: emojiSuggestions,
      pickerEmojis: catalog.groups.flatMap(group => group.emojis),
      namesOf: emoji =>
        sources.flatMap(source => [source[hexOf.get(emoji) ?? ''] ?? []].flat())
    }
  }

  afterEach(() => {
    jest.dontMock('./emojiSupport')
  })

  test(':clown offers 🤡', async () => {
    const { suggest } = await allNames()

    const clown = suggest('clown').find(each => each.avatar === '🤡')

    expect([':clown_face:', ':clown:']).toContain(clown?.label)
  })

  test('every emoji of the picker is found by one of its names', async () => {
    const { suggest, pickerEmojis, namesOf } = await allNames()

    expect(pickerEmojis.length).toBeGreaterThan(1000)
    const unreachable = pickerEmojis.filter(
      emoji =>
        !namesOf(emoji).some(name =>
          suggest(name).some(each => each.avatar === emoji)
        )
    )

    expect(unreachable).toEqual([])
  })
})
