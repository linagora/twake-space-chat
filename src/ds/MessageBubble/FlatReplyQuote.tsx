import { type ReactElement } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { oneLine } from '@/ds/text'
import { visuallyHidden } from '@/ds/visuallyHidden'

import { type Quote } from './ReplyQuote'

const COLUMN_GAP = 4
const ELBOW = 8
const NO_AVATAR_INDENT = 12
const QUOTE_MAX_PX = 600

const LINE = 24

export const quoteOffset = `${String(LINE + COLUMN_GAP)}px`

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
