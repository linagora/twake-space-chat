const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[0-9#*]️?⃣)/u

export function isJumboEmoji(text: string): boolean {
  const [first, ...rest] = segmenter.segment(text.trim())
  return first !== undefined && rest.length === 0 && EMOJI.test(first.segment)
}

export function leadingEmoji(text: string): string | null {
  const first = segmenter.segment(text)[Symbol.iterator]().next().value
  return first && EMOJI.test(first.segment) ? first.segment : null
}
