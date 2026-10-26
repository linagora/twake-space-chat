/** One letter compared without its case or accent: « É » as « e ». */
const fold = (char: string): string =>
  char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().charAt(0) || char

/**
 * Where the words of `query` appear in `text`, ignoring case and accents
 * (« quen » finds « Quentin », « elo » finds « Éloïse »), as sorted ranges
 * that never overlap.
 */
export function findMatches(
  text: string,
  query: string
): readonly (readonly [number, number])[] {
  const chars = Array.from(text)
  const folded = chars.map(fold).join('')
  // Offsets in UTF-16 units, as `text.slice` wants them
  const offsets: number[] = [0]
  chars.forEach(char => {
    offsets.push((offsets.at(-1) ?? 0) + char.length)
  })
  const ranges: [number, number][] = []
  const words = query.split(/\s+/).filter(Boolean)
  // A query closed with a space: its last word is a whole word
  const closed = /\s$/.test(query)
  const isLetter = (char: string | undefined): boolean =>
    char !== undefined && /[\p{L}\p{N}]/u.test(char)
  words.forEach((word, i) => {
    const needle = Array.from(word).map(fold).join('')
    const whole = closed && i === words.length - 1
    for (
      let at = folded.indexOf(needle);
      at !== -1;
      at = folded.indexOf(needle, at + 1)
    ) {
      if (
        whole &&
        (isLetter(folded[at - 1]) || isLetter(folded[at + needle.length]))
      )
        continue
      ranges.push([at, at + needle.length])
    }
  })
  ranges.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([...range])
  }
  return merged.map(([from, to]) => [offsets[from] ?? 0, offsets[to] ?? 0])
}
