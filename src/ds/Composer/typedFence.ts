/**
 * What follows the third backtick of « ``` » typed just before `caret` (the
 * change from `previous` to `next`), as Slack sees a fence being typed, or
 * null when no fence was typed. Only an insertion of backticks counts (a
 * key, or the end of a dead-key composition, which can write two), so a
 * pasted block never does; nor does a fourth backtick. On US International
 * the dead third backtick is committed with the key after it when they do
 * not combine (« `t »): that one character is returned, the rest being ''.
 *
 * Used by: closedFence, fenceClosing.
 */
function typedFence(
  previous: string,
  next: string,
  caret: number
): { start: number; end: number; tail: string } | null {
  const start = caret - (next.length - previous.length)
  // A deletion or no change leaves no backtick between start and caret
  const typed = next.slice(start, caret)
  if (
    !/^`+[^`\n]?$/.test(typed) ||
    next.slice(0, start) + next.slice(caret) !== previous
  )
    return null
  const tail = typed.replace(/^`+/, '')
  // Where the backticks of the fence end
  const end = caret - tail.length
  return next.slice(end - 3, end) === '```' && next[end - 4] !== '`'
    ? { start, end, tail }
    : null
}

/**
 * The card « ```code``` » makes once its closing « ``` » is typed just before
 * `caret` (the change from `previous` to `next`), or null: the line must hold
 * an opening « ``` » before it (not of four backticks or more, no other fence
 * between). Returns the part of `previous` it replaces (`from` the opening
 * fence to the caret, as `openCodeBlock` takes them: positions are in
 * `previous`, the text the composer still holds), its code, and the letter
 * that committed a dead closing backtick (`tail`, '' otherwise), which goes
 * at the start of the text after the card.
 *
 * Used by: Composer, on each change of a text field.
 */
export function closedFence(
  previous: string,
  next: string,
  caret: number
): { from: number; to: number; code: string; tail: string } | null {
  const fence = typedFence(previous, next, caret)
  if (!fence) return null
  const { start, end, tail } = fence
  // Where the closing fence starts: its first backticks may be there already
  const close = end - 3
  const lineStart = previous.lastIndexOf('\n', close - 1) + 1
  // The last « ``` » of the line, with no other fence up to the closing one
  const open = /(?<!`)```(?!`)(?:(?!```).)*$/.exec(
    previous.slice(lineStart, close)
  )
  if (!open) return null
  const from = lineStart + open.index
  return { from, to: start, code: previous.slice(from + 3, close), tail }
}

/**
 * The card once « ``` » typed at the end of its code closes it, or null:
 * its code without the backticks and the line break before them (the
 * fence's own), and what goes into the text after it (`after`: the letter
 * that committed a dead closing backtick, or '').
 *
 * Used by: Composer, on each settled change of a code card.
 */
export function fenceClosing(
  previous: string,
  next: string
): { code: string; after: string } | null {
  const fence = typedFence(previous, next, next.length)
  return fence
    ? {
        code: next.slice(0, fence.end - 3).replace(/\n$/, ''),
        after: fence.tail
      }
    : null
}
