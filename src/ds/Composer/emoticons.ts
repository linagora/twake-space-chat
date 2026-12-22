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

export function isEmoticon(token: string): boolean {
  return token === ':v' || token === ':V' || TABLE.some(([t]) => t === token)
}
