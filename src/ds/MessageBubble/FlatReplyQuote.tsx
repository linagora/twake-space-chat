// Local design system: what a message answers in « All on the left »
// (Clément, 2026-12-07, accepted design UG1C3sNohy7E9KMyKpDzsh): one plain line
// ABOVE the header, with the small avatar of the quoted author, his name in
// bold and the text, joined to the avatar column by a curved connector.
import { type ReactElement } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { oneLine } from '@/ds/text'
import { visuallyHidden } from '@/ds/visuallyHidden'

import { type Quote } from './ReplyQuote'

/** The gap of the column that holds the line and the header under it, in px. */
const COLUMN_GAP = 4
/** Radius of the elbow of the connector, in px. */
const ELBOW = 8
/** Space between the elbow and a quote that has no avatar column, in px. */
const NO_AVATAR_INDENT = 12
/** Widest the recall line grows, in px; a narrower column shrinks it. */
const QUOTE_MAX_PX = 600

/**
 * Height of the line, in px: the target size of WCAG 2.2. Fixed, so that the
 * avatar of the row can be moved down by it, whatever the text size.
 */
const LINE = 24

/** What the quote adds above the header: its line and the gap under it. */
export const quoteOffset = `${String(LINE + COLUMN_GAP)}px`

/**
 * The recall line of a reply in a flat row, and its connector.
 *
 * How it works: a box that holds the line (one MUI `ButtonBase` with `onClick`,
 * so the avatar, the name, the text and the keyboard all go to the message
 * answered) and, beside it, an `aria-hidden` connector: a 2 px line from the
 * centre of the avatar column, up and right to the line, with a rounded
 * corner. Without an avatar column (not the first message of a group) it
 * starts at the text edge instead.
 *
 * Used by: `FlatColumn`.
 *
 * @param avatarSize The width of the avatar column, in px.
 * @param hasAvatar Whether the row draws its avatar (first of its group).
 */
export function FlatReplyQuote({
  quote: { author, text, lead, trail, avatar, onClick },
  avatarSize,
  gap,
  hasAvatar
}: {
  quote: Quote
  avatarSize: number
  gap: number
  hasAvatar: boolean
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const reach = hasAvatar ? gap + avatarSize / 2 : NO_AVATAR_INDENT
  return (
    <Box
      sx={{
        position: 'relative',
        minWidth: 0,
        maxWidth: `${String(QUOTE_MAX_PX)}px`,
        paddingInlineStart: hasAvatar ? 0 : `${String(NO_AVATAR_INDENT)}px`
      }}
    >
      <Box
        aria-hidden
        data-testid="reply-connector"
        sx={{
          position: 'absolute',
          insetInlineStart: hasAvatar ? `-${String(reach)}px` : 0,
          width: `${String(reach)}px`,
          top: `${String(LINE / 2)}px`,
          height: `${String(LINE / 2 + COLUMN_GAP)}px`,
          boxSizing: 'border-box',
          borderTop: `2px solid ${palette.divider}`,
          borderInlineStart: `2px solid ${palette.divider}`,
          borderStartStartRadius: `${String(ELBOW)}px`,
          pointerEvents: 'none'
        }}
      />
      <Box
        data-testid="message-quote"
        {...(onClick ? { component: ButtonBase, onClick } : {})}
        sx={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          maxWidth: '100%',
          minWidth: 0,
          height: `${String(LINE)}px`,
          lineHeight: 1,
          color: 'text.secondary',
          textAlign: 'start',
          fontSize: rem(13),
          '&.Mui-focusVisible': {
            outline: `2px solid ${palette.primary.main}`
          }
        }}
      >
        <Box component="span" sx={visuallyHidden}>
          {lead}
          <bdi>{author}</bdi>
          {trail}{' '}
        </Box>
        {avatar ? (
          <Box
            component="span"
            aria-hidden
            sx={{ display: 'flex', flexShrink: 0 }}
          >
            {avatar}
          </Box>
        ) : null}
        {author ? (
          <Box
            component="bdi"
            aria-hidden
            className={capitalisedName(author)}
            sx={{
              ...oneLine,
              display: 'block',
              flexShrink: 0,
              maxWidth: '184px',
              fontWeight: 600
            }}
          >
            {author}
          </Box>
        ) : null}
        <Box component="span" dir="auto" sx={oneLine}>
          {text}
        </Box>
      </Box>
    </Box>
  )
}
