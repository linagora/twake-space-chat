// Local design system: what a message answers, drawn above its bubble (reply
// design B, asked by Clément, 2026-11-27): a caption « Reply to {name} », then
// a pale « ghost » bubble with the quoted text, which the bubble of the
// message overlaps.
import { type Theme } from '@mui/material/styles'
import { type ReactElement } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { rem } from '@/ds/rem'
import { oneLine } from '@/ds/text'

/** The message answered, as `MessageBubble` takes it. */
export interface Quote {
  /** The name of who wrote it; empty when unknown. */
  author: string
  text: string
  /** The words of the caption before and after the name (« Reply to »). */
  lead?: string
  trail?: string
  /** Goes to the message answered; without it, the quote is no button. */
  onClick?: () => void
}

/** How far the bubble of the message covers the foot of the ghost. */
const OVERLAP = 12
/** Under the quoted text: what shows (6 px), and what the bubble covers. */
const FOOT = 6 + OVERLAP
/** The gap of the column that holds the quote and the bubble. */
const COLUMN_GAP = 4
const CAPTION_GAP = 4
const GHOST_TOP = 8
/** Under the quoted text of a ghost nothing covers. */
const FLAT_FOOT = 8
/** The heights of the two lines, scaled with the text size. */
const CAPTION_LINE = 16
const TEXT_LINE = 18

/**
 * What the quote changes on the bubble under it: the ring of the background
 * of the conversation (`--conversation-ground`, set by `wallpaper`) that sets
 * the bubble apart from the ghost, and the quick reactions of the hover, drawn
 * in the bubble, moved above the quote so that they never hide it.
 *
 * Used by: `MessageBubbleView`.
 *
 * @param hasQuote Without a quote, nothing changes.
 * @param isFlat As in `ReplyQuote`: no ring either.
 * @returns `ring`, a box shadow or null, and the styles to spread in the `sx`
 * of the bubble.
 */
export function bubbleUnderQuote(
  theme: Theme,
  hasQuote: boolean,
  isFlat: boolean
): { ring: string | null; sx: object } {
  if (!hasQuote) return { ring: null, sx: {} }
  const lines = [CAPTION_LINE, TEXT_LINE].map(px => rem(px)(theme))
  // What the quote takes above the bubble, beside its two lines of text
  const rest =
    CAPTION_GAP + GHOST_TOP + (isFlat ? FLAT_FOOT + COLUMN_GAP : FOOT - OVERLAP)
  return {
    ring: isFlat
      ? null
      : `0 0 0 2px var(--conversation-ground, ${theme.vars.palette.background.paper})`,
    sx: {
      '& > [data-message-hover-reactions]': {
        bottom: `calc(100% + ${lines.join(' + ')} + ${String(rest)}px)`
      }
    }
  }
}

/**
 * The quote of a reply: the caption and the ghost bubble, one block.
 *
 * How it works: a column aligned as the bubble under it, indented past the
 * place of the avatar. With `onClick` the block is one MUI `ButtonBase`, so a
 * click on the caption or the text, and the keyboard, go to the message. A
 * negative bottom margin pulls the bubble over the foot of the ghost, which
 * its padding keeps free of text.
 *
 * Used by: `MessageBubble` (messages and albums).
 *
 * @param indent The place of the avatar at the start of the line, in px.
 * @param isFlat No overlap: the message has no bubble to lay over the ghost
 * (emoji only).
 */
export function ReplyQuote({
  quote: { author, text, lead, trail, onClick },
  onRight,
  indent,
  isFlat
}: {
  quote: Quote
  onRight: boolean
  indent: number
  isFlat: boolean
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const align = onRight ? 'flex-end' : 'flex-start'
  return (
    <Box
      sx={{
        // Logical side: with dir=rtl the avatar column is on the right
        paddingInlineStart: `${String(indent)}px`,
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: align,
        mb: isFlat ? 0 : `-${String(OVERLAP + COLUMN_GAP)}px`
      }}
    >
      <Box
        data-testid="message-quote"
        {...(onClick ? { component: ButtonBase, onClick } : {})}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: align,
          maxWidth: '100%',
          minWidth: 0,
          color: 'text.secondary',
          textAlign: 'start',
          '&.Mui-focusVisible > :last-child': {
            outline: `2px solid ${palette.primary.main}`
          }
        }}
      >
        <Box
          // The words of the app set the direction, not the document
          dir="auto"
          sx={{
            maxWidth: '100%',
            px: 0.5,
            mb: `${String(CAPTION_GAP)}px`,
            fontSize: rem(12),
            lineHeight: rem(CAPTION_LINE),
            ...oneLine
          }}
        >
          {/* U+FE0E: the arrow as text, never as an emoji */}
          <span aria-hidden>{'\u21A9\uFE0E '}</span>
          {lead}
          {/* A name in Arabic or Hebrew keeps its order in the sentence */}
          <bdi>{author}</bdi>
          {trail}
        </Box>
        <Box
          dir="auto"
          sx={{
            // Narrower than the widest bubble (520 px)
            maxWidth: 'min(100%, 460px)',
            boxSizing: 'border-box',
            px: 1.5,
            pt: `${String(GHOST_TOP)}px`,
            pb: `${String(isFlat ? FLAT_FOOT : FOOT)}px`,
            borderRadius: '16px',
            backgroundColor: theme.alpha(palette.background.paper, 0.7),
            // Paper on paper (Twake Space, a thread, no wallpaper): the line
            // shows the ghost
            outline: `1px solid ${palette.divider}`,
            outlineOffset: '-1px',
            fontSize: rem(13),
            lineHeight: rem(TEXT_LINE),
            ...oneLine
          }}
        >
          {text}
        </Box>
      </Box>
    </Box>
  )
}
