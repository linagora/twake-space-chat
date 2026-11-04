/**
 * The letters of a text, each with its accents: in a decomposed name
 * (« e » then U+0301) a mark must never be cut from its letter.
 */
const lettersOf = (text: string): string[] =>
  Array.from(text.matchAll(/\P{M}\p{M}*|\p{M}+/gu), ([letter]) => letter)

/** One letter compared without its case or accent: « É » as « e ». */
const fold = (letter: string): string =>
  letter.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().charAt(0) ||
  letter.charAt(0)

const isLetter = (char: string | undefined): boolean =>
  char !== undefined && /[\p{L}\p{N}]/u.test(char)

/** Where `needle` starts in `folded`, as whole words only when `whole`. */
function rangesOf(
  folded: string,
  needle: string,
  whole: boolean
): [number, number][] {
  const ranges: [number, number][] = []
  for (
    let at = folded.indexOf(needle);
    at !== -1;
    at = folded.indexOf(needle, at + 1)
  ) {
    const isCut =
      whole &&
      (isLetter(folded[at - 1]) || isLetter(folded[at + needle.length]))
    if (!isCut) ranges.push([at, at + needle.length])
  }
  return ranges
}

/** Sorted ranges that never overlap. */
function mergeRanges(ranges: [number, number][]): [number, number][] {
  const merged: [number, number][] = []
  for (const range of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1)
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([...range])
  }
  return merged
}

/**
 * Where the words of `query` appear in `text`, ignoring case and accents
 * (« quen » finds « Quentin », « elo » finds « Éloïse »), as sorted ranges
 * that never overlap.
 */
export function findMatches(
  text: string,
  query: string
): readonly (readonly [number, number])[] {
  const letters = lettersOf(text)
  const folded = letters.map(fold).join('')
  // Offsets in UTF-16 units, as `text.slice` wants them
  const offsets: number[] = [0]
  letters.forEach(letter => {
    offsets.push((offsets.at(-1) ?? 0) + letter.length)
  })
  const words = query.split(/\s+/).filter(Boolean)
  // A query closed with a space: its last word is a whole word
  const closed = /\s$/.test(query)
  const ranges = words.flatMap((word, i) =>
    rangesOf(
      folded,
      lettersOf(word).map(fold).join(''),
      closed && i === words.length - 1
    )
  )
  return mergeRanges(ranges).map(([from, to]) => [
    offsets[from] ?? 0,
    offsets[to] ?? 0
  ])
}
