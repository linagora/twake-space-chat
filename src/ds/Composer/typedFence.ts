/**
 * Whether the change from `previous` to `next` typed the third backtick of
 * « ``` » just before `caret`, as Slack sees a fence being typed. Only an
 * insertion of backticks counts (a key, or the end of a dead-key
 * composition, which can write two), so a pasted block never does; nor does
 * a fourth backtick.
 *
 * Used by: Composer, to open a code card in its text and to end one in it.
 */
export function typesFence(
  previous: string,
  next: string,
  caret: number
): boolean {
  const start = caret - (next.length - previous.length)
  // A deletion or no change leaves no backtick between start and caret
  return (
    next.slice(0, start) + next.slice(caret) === previous &&
    /^`+$/.test(next.slice(start, caret)) &&
    next.slice(caret - 3, caret) === '```' &&
    next[caret - 4] !== '`'
  )
}

/**
 * The card a fence typed in the text opens, or null: the part of `previous`
 * it replaces (from the backticks of the fence already there to the end of
 * the line) and its code (that line after the caret), as `openCodeBlock`
 * takes them. Positions are in `previous`, the text the composer still holds.
 *
 * Used by: Composer, on each change of a text field.
 */
export function fenceOpening(
  previous: string,
  next: string,
  caret: number
): { from: number; to: number; code: string } | null {
  if (!typesFence(previous, next, caret)) return null
  // Where the typed backticks were inserted, in both texts
  const start = caret - (next.length - previous.length)
  const end = previous.indexOf('\n', start)
  const to = end === -1 ? previous.length : end
  return { from: caret - 3, to, code: previous.slice(start, to) }
}

/**
 * The code of a card once « ``` » typed at its end closes it, or null: the
 * backticks are dropped, and the line break before them, the fence's own.
 *
 * Used by: Composer, on each change of a code card.
 */
export function fenceClosing(previous: string, next: string): string | null {
  return typesFence(previous, next, next.length)
    ? next.slice(0, -3).replace(/\n$/, '')
    : null
}
