/**
 * The « @query » just before the caret: an « @ » at the start of the text or
 * after a space, then no space up to the caret. `start` is the index of the
 * « @ ». Null when the caret is not in such a word.
 */
export function findMentionQuery(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const match = /(?:^|\s)@(@?[^\s@]*)$/.exec(text.slice(0, caret))
  if (!match) return null
  const query = match[1] ?? ''
  return { start: caret - query.length - 1, query }
}
