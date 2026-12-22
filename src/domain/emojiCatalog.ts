export interface RawEmoji {
  unicode: string
  label: string
  tags?: readonly string[]
  group?: number
}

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
  nameOf: (emoji: string) => string | undefined
  search: (query: string) => string[]
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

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
      const first = fold(query).trim()
      return [
        ...found.filter(entry => entry.label.startsWith(first)),
        ...found.filter(entry => !entry.label.startsWith(first))
      ].map(entry => entry.emoji)
    }
  }
}
