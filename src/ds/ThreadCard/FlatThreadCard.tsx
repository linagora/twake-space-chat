// Local design system: the thread button of « All on the left » (Clément,
// 2026-12-07, accepted design UG1C3sNohy7E9KMyKpDzsh): as wide as its content,
// at the edge of the text, no divider above it.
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

/** Faces past this many are left out: the count says how many replied. */
export const MAX_AVATARS = 3

/**
 * The thread button of a flat row: faces (rounded squares), the thread icon, the count, the
 * time of the last reply (from 769 px up only), and « View thread › » on hover or keyboard focus.
 *
 * How it works: one inline `ButtonBase` whose name is the count (the faces,
 * the time and the hover words are `aria-hidden`). Unread shows a dot and a
 * bold count, and says the unread count to screen readers as `ThreadCard`.
 * The `-4px` start margin lines the faces up with the text above.
 *
 * Used by: `ThreadCard`, when `isFlat`.
 */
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
        minHeight: 32,
        marginInlineStart: '-4px',
        padding: '4px 10px 4px 4px',
        borderRadius: '8px',
        textAlign: 'start',
        // Hovered tens of times a day: a quick change of colour (D633)
        transition: `background-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: {
          '&:hover': {
            backgroundColor: palette.action.hover,
            outline: `1px solid ${palette.divider}`
          },
          '&:hover [data-thread-view]': { display: 'inline' },
          // A narrow column: the hover words would make the button grow, so
          // they stay hidden (after the rule above, as specific as it)
          '@container timeline (max-width: 560px)': {
            '&:hover [data-thread-view]': { display: 'none' }
          }
        },
        '&.Mui-focusVisible': {
          outline: `2px solid ${palette.primary.main}`,
          outlineOffset: 1
        },
        '&.Mui-focusVisible [data-thread-view]': { display: 'inline' },
        '@container timeline (max-width: 560px)': {
          '&.Mui-focusVisible [data-thread-view]': { display: 'none' }
        }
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
        // flex centring in the 32 px pill; 20 px sits next to the 22 px faces
        sx={{ display: 'inline-flex', color: palette.primary.main }}
      >
        <Icon icon={Thread} size={20} />
      </Box>
      <Box
        component="span"
        sx={{
          fontSize: rem(13),
          lineHeight: rem(18),
          fontWeight: isUnread ? 700 : 500,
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
      {lastReplyLabel ? (
        <Box
          component="span"
          aria-hidden
          sx={{
            fontSize: rem(12),
            lineHeight: rem(18),
            color: palette.text.secondary,
            [theme.breakpoints.down('md')]: { display: 'none' },
            // A narrow column of a wide window (a side pane open) too: it
            // follows the width of the timeline, not of the window
            '@container timeline (max-width: 560px)': { display: 'none' }
          }}
        >
          {lastReplyLabel}
        </Box>
      ) : null}
      {viewLabel ? (
        <Box
          component="span"
          aria-hidden
          data-testid="thread-view"
          data-thread-view
          sx={{
            display: 'none',
            fontSize: rem(12),
            lineHeight: rem(18),
            color: palette.text.secondary
          }}
        >
          {viewLabel}
          <span aria-hidden>{' ›'}</span>
        </Box>
      ) : null}
      {isUnread && unreadLabel ? (
        <Box component="span" sx={visuallyHidden}>
          {`, ${unreadLabel}`}
        </Box>
      ) : null}
    </ButtonBase>
  )
}
