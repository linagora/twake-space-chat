import { type ComponentProps, type ReactElement, type ReactNode } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Button, ButtonBase, useTheme } from '@linagora/twake-mui'

import { CAN_HOVER } from '../hover'
import { EASE_OUT } from '../motion'
import { clampLines, oneLine } from '../text'

export interface RoomLinkCardProps {
  label: string
  avatar: ReactNode
  name: string
  details: string
  topic?: string
  actionLabel?: string
  onAction?: () => void
  isActionDisabled?: boolean
  onOpen: () => void
  isBelowText?: boolean
}

export function RoomLinkMark({
  icon
}: {
  icon: ComponentProps<typeof Icon>['icon']
}): ReactElement {
  const { palette } = useTheme().vars
  return (
    <Box
      aria-hidden="true"
      data-testid="room-link-card-mark"
      sx={{
        width: 40,
        height: 40,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: palette.text.secondary,
        backgroundColor: palette.action.hover
      }}
    >
      <Icon icon={icon} size={20} />
    </Box>
  )
}

export function RoomLinkCard({
  label,
  avatar,
  name,
  details,
  topic,
  actionLabel,
  onAction,
  isActionDisabled = false,
  onOpen,
  isBelowText = false
}: RoomLinkCardProps): ReactElement {
  const { palette } = useTheme().vars
  return (
    <Box
      data-testid="room-link-card"
      sx={{
        display: 'grid',
        gap: 1,
        width: 320,
        maxWidth: '100%',
        mt: isBelowText ? 1 : 0,
        p: 1.5,
        color: palette.text.primary,
        borderRadius: '12px',
        border: `1px solid ${palette.divider}`,
        backgroundColor: palette.background.paper,
        transition: `border-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: { '&:hover': { borderColor: palette.primary.main } }
      }}
    >
      <ButtonBase
        aria-label={label}
        data-testid="room-link-card-open"
        onClick={onOpen}
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'flex-start',
          gap: 1.5,
          minWidth: 0,
          textAlign: 'start',
          color: 'inherit',
          '&.Mui-focusVisible': {
            outline: `2px solid ${palette.primary.main}`,
            outlineOffset: 2
          }
        }}
      >
        <Box component="span" sx={{ flexShrink: 0, display: 'flex' }}>
          {avatar}
        </Box>
        <Box
          component="span"
          sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 0.25 }}
        >
          <Box
            component="span"
            dir="auto"
            sx={{ typography: 'subtitle2', fontWeight: 600, ...clampLines(2) }}
          >
            {name}
          </Box>
          {details ? (
            <Box
              component="span"
              sx={{
                typography: 'caption',
                color: palette.text.secondary,
                ...oneLine
              }}
            >
              {details}
            </Box>
          ) : null}
          {topic ? (
            <Box
              component="span"
              dir="auto"
              data-testid="room-link-card-topic"
              sx={{ typography: 'body2', mt: 0.5, ...clampLines(2) }}
            >
              {topic}
            </Box>
          ) : null}
        </Box>
      </ButtonBase>
      {actionLabel ? (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            variant="outlined"
            size="small"
            data-testid="room-link-card-action"
            disabled={isActionDisabled}
            onClick={onAction}
            sx={{ minHeight: 28, whiteSpace: 'nowrap' }}
          >
            {actionLabel}
          </Button>
        </Box>
      ) : null}
    </Box>
  )
}
