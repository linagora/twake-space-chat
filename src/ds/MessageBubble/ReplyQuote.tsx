// Local design system: what a message answers, drawn above its bubble (reply
// design B, asked by Clément, 2026-11-27): a caption « Reply to {name} », then
// a pale « ghost » bubble with the quoted text, which the bubble of the
// message overlaps.
import { type Theme } from '@mui/material/styles'
import { type ReactElement } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { useShort } from '@/ds/Density/Density'
import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { oneLine } from '@/ds/text'
import { visuallyHidden } from '@/ds/visuallyHidden'
import { wallpaper } from '@/ds/wallpaper'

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
/** The one line of the quote on a short screen: 14 px text. */
const SHORT_LINE = 20
/** Between the bubble and the ghost it covers. */
const GAP = 3
/** The radius of the bubble, which the gap follows. */
export const BUBBLE_RADIUS = 16

/**
 * What the quote changes on the bubble under it: the quick reactions of the
 * hover, drawn in the bubble, moved above the quote so that they never hide it.
 *
 * Used by: `MessageBubbleView`.
 *
 * @param hasQuote Without a quote, nothing changes.
 * @param isFlat As in `ReplyQuote`.
 * @param isShort Short screen: no caption, the one line of the ghost only.
 * @returns The styles to spread in the `sx` of the bubble.
 */
export function bubbleUnderQuote(
  theme: Theme,
  hasQuote: boolean,
  isFlat: boolean,
  isShort = false
): object {
  if (!hasQuote) return {}
  const lines = (isShort ? [SHORT_LINE] : [CAPTION_LINE, TEXT_LINE]).map(px =>
    rem(px)(theme)
  )
  // What the quote takes above the bubble, beside its lines of text
  const rest =
    (isShort ? 0 : CAPTION_GAP) +
    GHOST_TOP +
    (isFlat ? FLAT_FOOT + COLUMN_GAP : FOOT - OVERLAP)
  return {
    '& > [data-message-hover-reactions]': {
      bottom: `calc(100% + ${lines.join(' + ')} + ${String(rest)}px)`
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
  quote,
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
  const { author, lead, trail, onClick } = quote
  const isShort = useShort()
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
        {isShort ? null : (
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
        )}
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
            fontSize: rem(isShort ? 14 : 13),
            lineHeight: rem(isShort ? SHORT_LINE : TEXT_LINE),
            ...(isShort && { color: 'text.primary' }),
            ...oneLine
          }}
        >
          {isShort ? <ShortLine quote={quote} /> : quote.text}
        </Box>
      </Box>
    </Box>
  )
}

/**
 * What the ghost holds on a short screen, in one line: « ↩ {author} {text} ».
 * « Reply to » is said, not drawn; with no author « Reply » is drawn in its
 * place.
 */
function ShortLine({
  quote: { author, text, lead, trail }
}: {
  quote: Quote
}): ReactElement {
  return (
    <>
      {/* U+FE0E: the arrow as text, never as an emoji */}
      <span aria-hidden>{'\u21A9\uFE0E '}</span>
      <Box component="span" sx={author ? visuallyHidden : undefined}>
        {lead}
      </Box>
      {/* inline-block: ::first-letter of the capital does not reach an inline */}
      <Box
        component="bdi"
        className={capitalisedName(author)}
        sx={{ fontWeight: 600, display: 'inline-block' }}
      >
        {author}
      </Box>
      <Box component="span" sx={visuallyHidden}>
        {trail}
      </Box>{' '}
      {text}
    </>
  )
}

/**
 * The gap between the bubble of a reply and the ghost it covers: a band of
 * the conversation that follows the rounded top of the bubble.
 *
 * How it works: a child of the bubble, 3 px larger than it on every side,
 * painted with the same fixed wallpaper as the timeline, so both show one
 * sheet. A CSS mask keeps only the 3 px ring outside the bubble, and
 * `clip-path` only its part over the 12 px of overlap. CSS alone: nothing is
 * measured. The tint of a highlighted or ticked row (`--message-tint`) is laid
 * over it, so the gap never shows as a patch.
 *
 * Used by: `MessageBubble`, on a reply that has a bubble.
 */
export function QuoteGap(): ReactElement {
  return (
    <Box
      aria-hidden
      data-testid="message-quote-gap"
      sx={theme => ({
        position: 'absolute',
        inset: `-${String(GAP)}px`,
        padding: `${String(GAP)}px`,
        borderRadius: `${String(BUBBLE_RADIUS + GAP)}px`,
        pointerEvents: 'none',
        ...wallpaper(theme),
        // All of the box but its content box: the ring
        mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)',
        clipPath: `inset(0 0 calc(100% - ${String(GAP + OVERLAP)}px) 0)`,
        '&::after': {
          content: '""',
          position: 'absolute',
          inset: 0,
          backgroundColor: 'var(--message-tint, transparent)'
        }
      })}
    />
  )
}
