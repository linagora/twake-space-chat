const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
// An emoji: pictographic or presented as one, a flag, or a keycap (digit, # or *, U+20E3)
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[0-9#*]️?⃣)/u

/**
 * Whether a message holds one emoji and nothing else (spaces allowed): it is
 * drawn big, without a bubble (D226). A skin tone, a ZWJ sequence, a flag or
 * a keycap counts as one.
 */
export function isJumboEmoji(text: string): boolean {
  const [first, ...rest] = segmenter.segment(text.trim())
  return first !== undefined && rest.length === 0 && EMOJI.test(first.segment)
}

/** The emoji a text starts with, as one grapheme (`🏖️ Off`); null when none. */
export function leadingEmoji(text: string): string | null {
  const first = segmenter.segment(text)[Symbol.iterator]().next().value
  return first && EMOJI.test(first.segment) ? first.segment : null
}
