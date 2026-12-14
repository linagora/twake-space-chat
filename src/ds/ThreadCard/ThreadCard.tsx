// Local design system: the row of a thread at the foot of its root message,
// as in Discord (DECISION.md D3), drawn as the « Comments » row of the Twake
// Chat mockups (Figma uLw3iWnOEGaRlJnfPz4Pv0, node 40528:51342). No title:
// the root message sits just above. Candidate for twake-ui.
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
  /** « 3 comments »: the name of the button. */
  countLabel: string
  /** The people who replied, most recent first, 20 px each; three show. */
  avatars: readonly ReactNode[]
  isUnread: boolean
  /** « 2 unread messages »: said, and drawn as a dot (not by colour alone). */
  unreadLabel?: string
  /** Said and drawn as a check when the thread is resolved. */
  resolvedLabel?: string
  /** « All on the left »: the inline button of a flat row (`FlatThreadCard`). */
  isFlat?: boolean
  /** Flat only: « Last reply 10 min ago ». */
  lastReplyLabel?: string
  /** Flat only: « View thread », in place of `lastReplyLabel` on hover or focus. */
  viewLabel?: string
  onClick: () => void
  'data-testid'?: string
}

/**
 * The row under a root message that opens its thread: the faces of who
 * replied, the thread icon and « N comments », one native button whose name
 * is the count (the faces are decoration, hidden from screen readers).
 *
 * Its ring around each face takes `--bubble-color`, set by `MessageBubble`,
 * so that the overlap reads as a cut on the light blue of own messages too.
 *
 * Used by: MessageThreadCard, under a message (the `thread` slot of
 * MessageBubble) and under the call card of a call thread root (CallLine).
 */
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
  // A short screen: the row is 28 px (1 border, 24 icon, 3 padding)
  const isShort = useShort()
  // CSS variables: the colours follow the light or dark scheme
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
        // Hovered tens of times a day: a quick change of colour (D633)
        transition: `background-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: { '&:hover': { backgroundColor: palette.action.hover } },
        // Inside: the row runs edge to edge of the bubble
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
          // 2 px under the message body, scaled by the text size (D261)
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
        // A shape beside the colour (WCAG 1.4.1)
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
        // The comma: read as its own phrase after the count
        <Box component="span" sx={visuallyHidden}>
          {`, ${unreadLabel}`}
        </Box>
      ) : null}
    </ButtonBase>
  )
}
