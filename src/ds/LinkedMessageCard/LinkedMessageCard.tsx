import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { THUMBNAIL } from '../LinkPreviewCard/LinkPreviewCard'
import { CAN_HOVER } from '../hover'
import { EASE_OUT } from '../motion'
import { clampLines, oneLine } from '../text'

export interface LinkedMessageCardProps {
  label: string
  avatar: ReactNode
  senderName: string
  roomName: string
  date: string
  text: string
  isDeleted?: boolean
  thumbnail?: ReactNode
  isBelowText?: boolean
  onOpen: () => void
}

export function LinkedMessageCard({
  label,
  avatar,
  senderName,
  roomName,
  date,
  text,
  isDeleted = false,
  thumbnail,
  isBelowText = false,
  onOpen
}: LinkedMessageCardProps): ReactElement {
  const { palette } = useTheme().vars
  return (
    <ButtonBase
      data-testid="linked-message"
      aria-label={label}
      onClick={onOpen}
      sx={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
        gap: 1.5,
        width: 320,
        maxWidth: '100%',
        mt: isBelowText ? 1 : 0,
        p: 1.5,
        textAlign: 'start',
        color: palette.text.primary,
        borderRadius: '12px',
        border: `1px solid ${palette.divider}`,
        backgroundColor: palette.background.paper,
        transition: `border-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: { '&:hover': { borderColor: palette.primary.main } },
        '&.Mui-focusVisible': {
          outline: `2px solid ${palette.primary.main}`,
          outlineOffset: -2
        }
      }}
    >
      <Box
        component="span"
        sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 0.5 }}
      >
        <Box
          component="span"
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          {avatar}
          <Box
            component="span"
            dir="auto"
            sx={{
              flex: '0 1 auto',
              minWidth: 0,
              typography: 'subtitle2',
              fontWeight: 600,
              ...oneLine
            }}
          >
            {senderName}
          </Box>
          <Box
            component="span"
            sx={{
              flex: '1 1 0',
              minWidth: 0,
              typography: 'caption',
              color: palette.text.secondary,
              ...oneLine
            }}
          >
            <span dir="auto">{roomName}</span>
            {' · '}
            <span>{date}</span>
          </Box>
        </Box>
        <Box
          component="span"
          dir="auto"
          data-testid="linked-message-text"
          sx={{
            typography: 'body2',
            ...clampLines(3),
            ...(isDeleted
              ? { color: palette.text.secondary, fontStyle: 'italic' }
              : {})
          }}
        >
          {text}
        </Box>
      </Box>
      {thumbnail ? (
        <Box
          component="span"
          data-testid="linked-message-thumbnail"
          sx={{
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            width: THUMBNAIL,
            height: THUMBNAIL,
            overflow: 'hidden',
            borderRadius: '8px',
            color: palette.text.secondary,
            backgroundColor: palette.action.hover,
            '& img': {
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }
          }}
        >
          {thumbnail}
        </Box>
      ) : null}
    </ButtonBase>
  )
}
