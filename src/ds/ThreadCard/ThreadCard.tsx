import { type ReactElement, type ReactNode } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { useShort } from '@/ds/Density/Density'
import { CAN_HOVER } from '@/ds/hover'
import { rem } from '@/ds/rem'

import { AvatarStack } from '../AvatarStack/AvatarStack'
import { ResolvedMark } from '../ResolvedMark/ResolvedMark'
import { Thread } from '../icons'
import { EASE_OUT } from '../motion'
import { visuallyHidden } from '../visuallyHidden'
import { FlatThreadCard, MAX_AVATARS } from './FlatThreadCard'

export interface ThreadCardProps {
  countLabel: string
  avatars: readonly ReactNode[]
  isUnread: boolean
  unreadLabel?: string
  resolvedLabel?: string
  isFlat?: boolean
  lastReplyLabel?: string
  viewLabel?: string
  onClick: () => void
  'data-testid'?: string
}

export function ThreadCard(props: ThreadCardProps): ReactElement {
  return props.isFlat ? (
    <FlatThreadCard {...props} />
  ) : (
    <RowThreadCard {...props} />
  )
}

function RowThreadCard({
  countLabel,
  avatars,
  isUnread,
  unreadLabel,
  resolvedLabel,
  onClick,
  'data-testid': testId
}: ThreadCardProps): ReactElement {
  const theme = useTheme()
  const isShort = useShort()
  const palette = theme.vars.palette
  return (
    <ButtonBase
      data-testid={testId}
      onClick={onClick}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: 1,
        width: '100%',
        px: 2,
        py: isShort ? '1.5px' : 1,
        textAlign: 'left',
        borderTop: `1px solid ${palette.divider}`,
        transition: `background-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: { '&:hover': { backgroundColor: palette.action.hover } },
        '&.Mui-focusVisible': {
          outline: `2px solid ${palette.primary.main}`,
          outlineOffset: -2
        }
      }}
    >
      {avatars.length > 0 ? (
        <AvatarStack
          isFlush
          overlap={2}
          ringColor={`var(--bubble-color, ${palette.background.paper})`}
          slotTestId="thread-replier"
        >
          {avatars.slice(0, MAX_AVATARS)}
        </AvatarStack>
      ) : null}
      <Box
        component="span"
        aria-hidden
        data-testid="thread-icon"
        sx={{ display: 'inline-flex', color: palette.primary.main }}
      >
        <Icon icon={Thread} size={24} />
      </Box>
      <Box
        component="span"
        sx={{
          fontSize: rem(13),
          lineHeight: rem(18),
          fontWeight: 500,
          letterSpacing: '0.25px',
          color: palette.primary.main
        }}
      >
        {countLabel}
      </Box>
      {resolvedLabel ? <ResolvedMark label={resolvedLabel} /> : null}
      {isUnread ? (
        <Box
          component="span"
          aria-hidden
          sx={{
            flexShrink: 0,
            width: 8,
            height: 8,
            borderRadius: '50%',
            backgroundColor: palette.primary.main
          }}
        />
      ) : null}
      {isUnread && unreadLabel ? (
        <Box component="span" sx={visuallyHidden}>
          {`, ${unreadLabel}`}
        </Box>
      ) : null}
    </ButtonBase>
  )
}
