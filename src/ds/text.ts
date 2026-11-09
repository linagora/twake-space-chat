// Local design system: how text and numbers of any length sit in a box
// (Emil skills audit, D632). One rule each, spread in `sx` where it applies.

/**
 * Figures of one width: a timer that ticks, a count that grows or a column
 * of times keeps its width, so nothing beside it moves. Inter carries `tnum`.
 *
 * Used by: RoomRow (time, UnreadBadge), ReactionChips, RecordingBar,
 * VoicePlayer, AudioPlayer.
 */
export const tabularNums = { fontVariantNumeric: 'tabular-nums' } as const

/** One line, cut by an ellipsis at its end. */
export const oneLine = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
} as const

/**
 * At most `lines` lines, cut by an ellipsis; a word with no break (a Matrix
 * id, a long German word) breaks anywhere rather than overflow its box.
 *
 * Used by: PanelHero, CallInvite, SpaceCard.
 */
export const clampLines = (lines: number) =>
  ({
    display: '-webkit-box',
    WebkitLineClamp: lines,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    overflowWrap: 'anywhere'
  }) as const

/**
 * « 1,284 » in English, « 1 284 » in French: a count with the separators of
 * `locale`, by default the language of the page (`<html lang>`, set by
 * `app/main.tsx`), English when none.
 *
 * Used by: ReactionChips, `ui/useI18n` (every `smart_count`).
 */
export function formatCount(
  count: number,
  locale: string = document.documentElement.lang || 'en'
): string {
  return new Intl.NumberFormat(locale).format(count)
}
