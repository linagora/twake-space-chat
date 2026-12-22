const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

const graphemes = (word: string): string[] =>
  Array.from(segmenter.segment(word), part => part.segment)

const startsWithLetter = (word: string): boolean => /^[\p{L}\p{N}]/u.test(word)

export function getInitials(name: string): string {
  const localpart = /^@([^:]+):/.exec(name.trim())?.[1]
  const words = (localpart?.replace(/[._=-]+/g, ' ') ?? name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const lettered = words.filter(startsWithLetter)
  const kept = lettered.length > 0 ? lettered : words
  const first = graphemes(kept.at(0) ?? '')
  if (kept.length < 2) return first.slice(0, 2).join('').toUpperCase()
  const last = graphemes(kept.at(-1) ?? '')
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
}
