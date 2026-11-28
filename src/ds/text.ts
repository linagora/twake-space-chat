// Local design system: how text and numbers of any length sit in a box
// (Emil skills audit, D632). One rule each, spread in `sx` where it applies.
import { rem } from './rem'

/**
 * Figures of one width: a timer that ticks, a count that grows or a column
 * of times keeps its width, so nothing beside it moves. Inter carries `tnum`.
 *
 * Used by: RoomRow (time, UnreadBadge), ReactionChips, RecordingBar,
 * VoicePlayer, AudioPlayer.
 */
export const tabularNums = { fontVariantNumeric: 'tabular-nums' } as const

/**
 * The text of a message as its bubble draws it: its size, headings at that
 * size with no margin, paragraphs with none, lists with their own bullets
 * and indent, whatever list holds the box (a list item does not pass on its
 * `list-style: none`, nor make them nested lists).
 *
 * Used by: MessageBubble, PinnedCard.
 */
export const messageText = {
  fontSize: rem(15),
  lineHeight: rem(20),
  '& h1, & h2, & h3, & h4, & h5, & h6': { fontSize: '1em', m: 0 },
  '& p': { m: 0 },
  '& ul, & ol': { my: 0.5, pl: 3 },
  '& ul': { listStyleType: 'disc' },
  '& ol': { listStyleType: 'decimal' },
  // The browser's defaults by depth, as the bubble had before (ui-auditor)
  '& :is(ul, ol) ul': { listStyleType: 'circle' },
  '& :is(ul, ol) :is(ul, ol) ul': { listStyleType: 'square' }
} as const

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
