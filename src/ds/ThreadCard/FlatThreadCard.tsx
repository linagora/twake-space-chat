import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, ButtonBase, useTheme } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { rem } from '@/ds/rem'

import { AvatarStack } from '../AvatarStack/AvatarStack'
import { ResolvedMark } from '../ResolvedMark/ResolvedMark'
import { Thread } from '../icons'
import { EASE_OUT } from '../motion'
import { visuallyHidden } from '../visuallyHidden'
import { type ThreadCardProps } from './ThreadCard'

export const MAX_AVATARS = 3

export function FlatThreadCard({
  countLabel,
  avatars,
  isUnread,
  unreadLabel,
  resolvedLabel,
  lastReplyLabel,
  viewLabel,
  onClick,
  'data-testid': testId
}: ThreadCardProps): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  return (
    <ButtonBase
      data-testid={testId}
      onClick={onClick}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        maxWidth: '100%',
        minHeight: 32,
        marginInlineStart: '-4px',
        padding: '4px 10px 4px 4px',
        borderRadius: '8px',
        textAlign: 'start',
        transition: `background-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: {
          '&:hover': {
            backgroundColor: palette.action.hover,
            outline: `1px solid ${palette.divider}`
          },
          '&:hover [data-thread-view]': { visibility: 'visible' },
          '&:hover [data-thread-last]': { visibility: 'hidden' }
        },
        '&.Mui-focusVisible': {
          outline: `2px solid ${palette.primary.main}`,
          outlineOffset: 1
        },
        '&.Mui-focusVisible [data-thread-view]': { visibility: 'visible' },
        '&.Mui-focusVisible [data-thread-last]': { visibility: 'hidden' }
      }}
    >
      {avatars.length > 0 ? (
        <AvatarStack
          isFlush
          isSquare
          overlap={4}
          ringColor={palette.background.paper}
          slotTestId="thread-replier"
        >
          {avatars.slice(0, MAX_AVATARS)}
        </AvatarStack>
      ) : null}
      <Box
        component="span"
        aria-hidden
        data-testid="thread-icon"
        sx={{
          display: 'inline-flex',
          flexShrink: 0,
          color: palette.primary.main
        }}
      >
        <Icon icon={Thread} size={20} />
      </Box>
      <Box
        component="span"
        sx={{
          fontSize: rem(13),
          lineHeight: rem(18),
          fontWeight: isUnread ? 700 : 500,
          flexShrink: 0,
          whiteSpace: 'nowrap',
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
          data-testid="thread-unread-dot"
          sx={{
            flexShrink: 0,
            width: 8,
            height: 8,
            borderRadius: '50%',
            backgroundColor: palette.primary.main
          }}
        />
      ) : null}
      {lastReplyLabel || viewLabel ? (
        <ThreadHint lastReplyLabel={lastReplyLabel} viewLabel={viewLabel} />
      ) : null}
      {isUnread && unreadLabel ? (
        <Box component="span" sx={visuallyHidden}>
          {`, ${unreadLabel}`}
        </Box>
      ) : null}
    </ButtonBase>
  )
}

function ThreadHint({
  lastReplyLabel,
  viewLabel
}: Pick<ThreadCardProps, 'lastReplyLabel' | 'viewLabel'>): ReactElement {
  const theme = useTheme()
  const text = {
    gridArea: '1 / 1',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    fontSize: rem(12),
    lineHeight: rem(18),
    color: theme.vars.palette.text.secondary
  }
  return (
    <Box
      component="span"
      aria-hidden
      data-testid="thread-hint"
      sx={{
        display: 'inline-grid',
        gridTemplateColumns: 'minmax(0, max-content)',
        minWidth: 0,
        flexShrink: 1,
        whiteSpace: 'nowrap',
        '@container timeline (max-width: 560px)': { display: 'none' }
      }}
    >
      {lastReplyLabel ? (
        <Box
          component="span"
          data-thread-last
          sx={{ ...text, [theme.breakpoints.down('md')]: { display: 'none' } }}
        >
          {lastReplyLabel}
        </Box>
      ) : null}
      {viewLabel ? (
        <Box
          component="span"
          data-testid="thread-view"
          data-thread-view
          sx={{ ...text, visibility: 'hidden' }}
        >
          {viewLabel}
          <span aria-hidden>{' ›'}</span>
        </Box>
      ) : null}
    </Box>
  )
}
