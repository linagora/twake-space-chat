const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
// An emoji: pictographic or presented as one, a flag, or a keycap (digit, # or *, U+20E3)
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|[0-9#*]️?⃣)/u

/**
 * How many emoji a message holds when it holds nothing else but 1 to 3 of
 * them (spaces allowed), else 0: those are drawn big (D-jumbo). A skin tone,
 * a ZWJ sequence, a flag or a keycap counts as one.
 */
export function countJumboEmoji(text: string): 1 | 2 | 3 | 0 {
  const emojis = [...segmenter.segment(text.trim())]
    .map(each => each.segment)
    .filter(segment => !/^\s+$/u.test(segment))
  if (emojis.length < 1 || emojis.length > 3) return 0
  return emojis.every(each => EMOJI.test(each))
    ? (emojis.length as 1 | 2 | 3)
    : 0
}
