import { type Theme } from '@mui/material/styles'
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { oneLine } from '@/ds/text'
import { visuallyHidden } from '@/ds/visuallyHidden'
import { wallpaper } from '@/ds/wallpaper'

export interface Quote {
  author: string
  text: string
  lead?: string
  trail?: string
  avatar?: ReactNode
  onClick?: () => void
}

const OVERLAP = 12
const FOOT = 6 + OVERLAP
const COLUMN_GAP = 4
const GHOST_TOP = 8
const FLAT_FOOT = 8
const TEXT_LINE = 18
const GAP = 3
const AUTHOR_MAX_WIDTH = '184px'
export const BUBBLE_RADIUS = 16

export function bubbleUnderQuote(
  theme: Theme,
  hasQuote: boolean,
  isFlat: boolean
): object {
  if (!hasQuote) return {}
  const rest = GHOST_TOP + (isFlat ? FLAT_FOOT + COLUMN_GAP : FOOT - OVERLAP)
  return {
    '& > [data-message-hover-reactions]': {
      bottom: `calc(100% + ${rem(TEXT_LINE)(theme)} + ${String(rest)}px)`
    }
  }
}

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
          <bdi>{author}</bdi>
          {trail}{' '}
        </Box>
        <Box
          sx={{
            display: 'flex',
            gap: 0.5,
            maxWidth: 'min(100%, 460px)',
            boxSizing: 'border-box',
            px: 1.5,
            pt: `${String(GHOST_TOP)}px`,
            pb: `${String(isFlat ? FLAT_FOOT : FOOT)}px`,
            borderRadius: '16px',
            backgroundColor: theme.alpha(palette.background.paper, 0.7),
            outline: `1px solid ${palette.divider}`,
            outlineOffset: '-1px',
            fontSize: rem(13),
            lineHeight: rem(TEXT_LINE)
          }}
        >
          <Box component="span" aria-hidden sx={{ flexShrink: 0 }}>
            {'\u21A9\uFE0E'}
          </Box>
          {author ? (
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
          <Box component="span" dir="auto" sx={oneLine}>
            {text}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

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
