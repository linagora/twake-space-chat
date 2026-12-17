// Longest first: « </3 » must win over « <3 » and « :-) » over a shorter one
const TABLE: [string, string][] = [
  [':)', '🙂'],
  [':-)', '🙂'],
  [':(', '🙁'],
  [':-(', '🙁'],
  [':D', '😄'],
  [':-D', '😄'],
  [';)', '😉'],
  [';-)', '😉'],
  [':P', '😛'],
  [':p', '😛'],
  [':-P', '😛'],
  [':-p', '😛'],
  [';P', '😜'],
  [';p', '😜'],
  [':O', '😮'],
  [':o', '😮'],
  [':-O', '😮'],
  [':-o', '😮'],
  [":'(", '😢'],
  [':|', '😐'],
  [':-|', '😐'],
  [':/', '😕'],
  [':-/', '😕'],
  ['XD', '😆'],
  ['xD', '😆'],
  ['B)', '😎'],
  ['B-)', '😎'],
  [':*', '😘'],
  [':-*', '😘'],
  ['<3', '❤️'],
  ['</3', '💔'],
  [':3', '😺'],
  ['^^', '😊']
]
const EMOTICONS = TABLE.sort((a, b) => b[0].length - a[0].length)

/**
 * The classic emoticon (« :D », « :-) », « <3 »…) that ends `text` at index
 * `end`, with where it starts and its emoji, or null. It must start the text
 * or follow a whitespace: « http://x:D » and « 12:30 » stay as they are.
 *
 * Used by: typedEmoticon.
 */
export function emoticonBefore(
  text: string,
  end: number
): { start: number; emoji: string } | null {
  for (const [token, emoji] of EMOTICONS) {
    const start = end - token.length
    if (
      start >= 0 &&
      text.startsWith(token, start) &&
      /^$|\s/.test(text[start - 1] ?? '')
    ) {
      return { start, emoji }
    }
  }
  return null
}

/**
 * `token` is an emoticon of the table, or « :v » (the Pac-Man the bubbles
 * draw, never replaced): « :P » is no start of a shortcode.
 *
 * Used by: ConversationComposer, to keep the shortcode list closed.
 */
export function isEmoticon(token: string): boolean {
  return token === ':v' || token === ':V' || TABLE.some(([t]) => t === token)
}
