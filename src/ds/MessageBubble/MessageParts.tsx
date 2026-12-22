import { type ReactElement, type ReactNode } from 'react'

import { Icon, Pin } from '@linagora/twake-icons'
import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { rem } from '@/ds/rem'
import { messageText } from '@/ds/text'

import { AuthorButton } from './AuthorButton'

export function BotBadge({ label }: { label: string }): ReactElement {
  return (
    <Box
      component="span"
      data-testid="bot-badge"
      sx={{
        display: 'inline-block',
        flexShrink: 0,
        ml: 0.75,
        px: 0.75,
        borderRadius: 1,
        typography: 'caption',
        fontWeight: 600,
        lineHeight: '18px',
        color: 'text.secondary',
        border: 1,
        borderColor: 'divider',
        verticalAlign: 'middle'
      }}
    >
      {label}
    </Box>
  )
}

export function MessageMeta({
  isPinned,
  pinnedLabel,
  editedLabel,
  beforeTime,
  time,
  status,
  isTrailing = false,
  isSecondary = false
}: {
  isPinned: boolean
  pinnedLabel: string | undefined
  editedLabel: string | null | undefined
  beforeTime: ReactNode
  time: ReactNode
  status: ReactNode
  isTrailing?: boolean
  isSecondary?: boolean
}): ReactElement {
  return (
    <Typography
      variant="caption"
      color={isSecondary ? 'textSecondary' : 'textDisabled'}
      sx={{
        fontWeight: 400,
        ml: isTrailing ? 0 : 'auto',
        display: 'inline-flex',
        alignItems: 'center',
        minHeight: rem(18),
        gap: 0.5,
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        whiteSpace: 'nowrap'
      }}
    >
      {isPinned ? (
        <Box
          component="span"
          role="img"
          aria-label={pinnedLabel}
          data-testid="message-pin-mark"
          sx={{ display: 'inline-flex' }}
        >
          <Icon icon={Pin} size={14} />
        </Box>
      ) : null}
      {editedLabel ? <span>{editedLabel}</span> : null}
      {beforeTime}
      <Box
        component="span"
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
      >
        <Box component="span" sx={{ textBox: 'trim-both cap alphabetic' }}>
          {time}
        </Box>
        {status}
      </Box>
    </Typography>
  )
}

export function AuthorName({
  author,
  authorLabel,
  botLabel,
  authorMark,
  onAuthorClick,
  isFlat = false
}: {
  isFlat?: boolean
  author: string
  authorLabel: string | undefined
  botLabel: string | null | undefined
  authorMark?: ReactNode
  onAuthorClick: (() => void) | undefined
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        mb: isFlat ? 0 : 0.25,
        minWidth: 0
      }}
    >
      <AuthorButton onClick={onAuthorClick} label={authorLabel}>
        <Typography
          variant="caption"
          component="div"
          noWrap
          dir="auto"
          className={capitalisedName(author)}
          sx={{
            fontWeight: isFlat ? 600 : 500,
            ...(isFlat
              ? {
                  fontSize: messageText.fontSize,
                  lineHeight: messageText.lineHeight
                }
              : { letterSpacing: '0.5px' }),
            color: isFlat ? palette.text.primary : palette.primary.main
          }}
        >
          {author}
        </Typography>
      </AuthorButton>
      {authorMark ? (
        <Box
          component="span"
          sx={{
            ml: 0.5,
            flexShrink: 0,
            lineHeight: 1,
            fontSize: isFlat
              ? messageText.fontSize
              : theme.typography.caption.fontSize
          }}
        >
          {authorMark}
        </Box>
      ) : null}
      {botLabel ? <BotBadge label={botLabel} /> : null}
    </Box>
  )
}
