// The initials of a name, cut by grapheme: `getInitials` of twake-mui cuts by
// UTF-16 unit and keeps half an emoji (« Team lunch 🍕 » gave « T� »).
// Candidate for twake-ui.
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

const graphemes = (word: string): string[] =>
  Array.from(segmenter.segment(word), part => part.segment)

const startsWithLetter = (word: string): boolean => /^[\p{L}\p{N}]/u.test(word)

/** Two letters of a name: of its first and last words, or of its only one. */
export function getInitials(name: string): string {
  // A Matrix id (no display name): the words of its local part, never « @ »
  // (« @john.doe:server » gives « JD »)
  const localpart = /^@([^:]+):/.exec(name.trim())?.[1]
  const words = (localpart?.replace(/[._=-]+/g, ' ') ?? name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  // A word that is an emoji or a sign does not give an initial, unless the
  // name has nothing else
  const lettered = words.filter(startsWithLetter)
  const kept = lettered.length > 0 ? lettered : words
  const first = graphemes(kept.at(0) ?? '')
  if (kept.length < 2) return first.slice(0, 2).join('').toUpperCase()
  const last = graphemes(kept.at(-1) ?? '')
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
}
