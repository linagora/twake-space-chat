/** An emoji of the Unicode data (emojibase, compact form), in one language. */
export interface RawEmoji {
  unicode: string
  label: string
  tags?: readonly string[]
  /** Unicode group; none for the skin tone components. */
  group?: number
}

/** The groups of the picker, in order: the Unicode group number and its key. */
export const EMOJI_GROUPS = [
  [0, 'smileys'],
  [1, 'people'],
  [3, 'animals'],
  [4, 'food'],
  [5, 'travel'],
  [6, 'activities'],
  [7, 'objects'],
  [8, 'symbols'],
  [9, 'flags']
] as const

export interface EmojiCatalog {
  groups: { id: string; emojis: string[] }[]
  /** The name of an emoji in the language of the data. */
  nameOf: (emoji: string) => string | undefined
  /** The emojis whose name or tags contain every word of the query. */
  search: (query: string) => string[]
}

/** Lower case without accents: « ÉCLAIR » finds « éclair » and « eclair ». */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

// ponytail: the base emoji only, no skin tones (`skins` of the data)
export function buildEmojiCatalog(raw: readonly RawEmoji[]): EmojiCatalog {
  const names = new Map<string, string>()
  const entries = raw
    .filter(entry => entry.group !== undefined)
    .map(entry => {
      names.set(entry.unicode, entry.label)
      return {
        emoji: entry.unicode,
        label: fold(entry.label),
        text: fold([entry.label, ...(entry.tags ?? [])].join(' '))
      }
    })
  return {
    groups: EMOJI_GROUPS.map(([number, id]) => ({
      id,
      emojis: raw
        .filter(entry => entry.group === number)
        .map(entry => entry.unicode)
    })),
    nameOf: emoji => names.get(emoji),
    search: query => {
      const words = fold(query).split(/\s+/).filter(Boolean)
      if (words.length === 0) return []
      const found = entries.filter(entry =>
        words.every(word => entry.text.includes(word))
      )
      // The name that starts with the query first, the rest in data order
      const first = fold(query).trim()
      return [
        ...found.filter(entry => entry.label.startsWith(first)),
        ...found.filter(entry => !entry.label.startsWith(first))
      ].map(entry => entry.emoji)
    }
  }
}
