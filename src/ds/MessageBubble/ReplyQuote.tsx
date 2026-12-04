// Local design system: what a message answers, drawn above its bubble (reply
// design B, asked by Clément, 2026-11-27; smaller since 2026-12-02): a pale
// « ghost » bubble with an arrow and the quoted text on one line, which the
// bubble of the message overlaps. Between the arrow and the text stands the
// quoted author in bold (Clément, 2026-12-02, reverses the part of D861 that
// hid the name); « Reply to {name} » stays for screen readers.
import { type Theme } from '@mui/material/styles'
import { type ReactElement } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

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
  /** The words around the name (« Reply to »), for screen readers alone. */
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
const GHOST_TOP = 8
/** Under the quoted text of a ghost nothing covers. */
const FLAT_FOOT = 8
/** The height of the line of text, scaled with the text size. */
const TEXT_LINE = 18
/** Between the bubble and the ghost it covers. */
const GAP = 3
/** 40 % of the 460 px ghost; a percentage would follow the content, which cuts a name before a short text. */
const AUTHOR_MAX_WIDTH = '184px'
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
 * @returns The styles to spread in the `sx` of the bubble.
 */
export function bubbleUnderQuote(
  theme: Theme,
  hasQuote: boolean,
  isFlat: boolean
): object {
  if (!hasQuote) return {}
  // What the quote takes above the bubble, beside its line of text
  const rest = GHOST_TOP + (isFlat ? FLAT_FOOT + COLUMN_GAP : FOOT - OVERLAP)
  return {
    '& > [data-message-hover-reactions]': {
      bottom: `calc(100% + ${rem(TEXT_LINE)(theme)} + ${String(rest)}px)`
    }
  }
}

/**
 * The quote of a reply: the ghost bubble (arrow, quoted author, quoted text),
 * and its caption for screen readers.
 *
 * How it works: a column aligned as the bubble under it, indented past the
 * place of the avatar. With `onClick` the block is one MUI `ButtonBase`, so a
 * click on the arrow or the text, and the keyboard, go to the message. A
 * negative bottom margin pulls the bubble over the foot of the ghost, which
 * its padding keeps free of text.
 *
 * Used by: `MessageBubble` (messages and albums).
 *
 * @param indent The place of the avatar at the start of the line, in px.
 * @param isFlat No overlap: the message has no bubble to lay over the ghost
 * (emoji only).
 * @param isPlain « All on the left »: no pill, one plain line at the left edge
 * of the text, as wide as the row (Clément, 2026-12-04).
 */
export function ReplyQuote({
  quote: { author, text, lead, trail, onClick },
  onRight,
  indent,
  isFlat,
  isPlain = false
}: {
  quote: Quote
  onRight: boolean
  indent: number
  isFlat: boolean
  isPlain?: boolean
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
          // Holds the hidden caption, which would else widen the timeline
          position: 'relative',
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
        <Box component="span" sx={visuallyHidden}>
          {lead}
          {/* A name in Arabic or Hebrew keeps its order in the sentence */}
          <bdi>{author}</bdi>
          {/* The space keeps the name apart from the quoted text */}
          {trail}{' '}
        </Box>
        <Box
          sx={{
            display: 'flex',
            gap: 0.5,
            // Narrower than the widest bubble (520 px); the plain line runs
            // as wide as the row
            maxWidth: isPlain ? '100%' : 'min(100%, 460px)',
            boxSizing: 'border-box',
            ...(isPlain
              ? { pb: '2px' }
              : {
                  px: 1.5,
                  pt: `${String(GHOST_TOP)}px`,
                  pb: `${String(isFlat ? FLAT_FOOT : FOOT)}px`,
                  borderRadius: '16px',
                  backgroundColor: theme.alpha(palette.background.paper, 0.7),
                  // Paper on paper (Twake Space, a thread, no wallpaper): the
                  // line shows the ghost
                  outline: `1px solid ${palette.divider}`,
                  outlineOffset: '-1px'
                }),
            fontSize: rem(13),
            lineHeight: rem(TEXT_LINE)
          }}
        >
          {/* U+FE0E: the arrow as text, never as an emoji */}
          <Box component="span" aria-hidden sx={{ flexShrink: 0 }}>
            {'\u21A9\uFE0E'}
          </Box>
          {author ? (
            // A box that is not inline, for the capital of `::first-letter`
            // (D209); aria-hidden, the hidden caption says the name. One
            // line cut by an ellipsis, a max-width that leaves room for the
            // text after a name of 200 characters.
            <Box
              component="bdi"
              aria-hidden
              className={capitalisedName(author)}
              sx={{
                ...oneLine,
                display: 'block',
                flexShrink: 0,
                maxWidth: AUTHOR_MAX_WIDTH,
                fontWeight: 600
              }}
            >
              {author}
            </Box>
          ) : null}
          {/* Its own box: a text in Arabic or Hebrew is cut at its own end,
            and leaves the arrow in place */}
          <Box component="span" dir="auto" sx={oneLine}>
            {text}
          </Box>
        </Box>
      </Box>
    </Box>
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
