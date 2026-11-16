// Local design system: one call as a bubble of the conversation (Clément,
// 2026-11-13): a bare camera or phone, a bold title, a status under it (a
// red « Missed » or « Canceled », or a green duration, each after an arrow)
// and the time at the right. Own calls stand on the right in the colour of own
// bubbles, the others on the left. It takes its words from its caller and has
// no action. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { AVATAR_GAP, AVATAR_SIZE } from '../MessageBubble/MessageBubble'
import { CallHandset, Videocam, icon } from '../icons'
import { tabularNums } from '../text'

// Material « call_made », « call_received » and « call_missed »: the way the
// call went
const ArrowOut = icon('M9 5v2h6.59L4 18.59 5.41 20 17 8.41V15h2V5z')
const ArrowMissed = icon('M19.59 7 12 14.59 6.41 9H11V7H3v8h2v-4.59l7 7 9-9z')
const ArrowIn = icon('M20 5.41 18.59 4 7 15.59V9H5v10h10v-2H8.41z')

const ARROWS = { missed: ArrowMissed, in: ArrowIn, out: ArrowOut }

export interface CallLineProps {
  /** Placed by the caller: on the right in the colour of own messages. */
  isOwn: boolean
  isVideo: boolean
  /** The arrow: an incoming call missed, an incoming call answered, or one of the user's. */
  direction: 'missed' | 'in' | 'out'
  /** « Incoming Video Call ». */
  title: string
  /** « Missed », « Canceled » or a duration. */
  status: string
  /** `error`: nobody answered (red); `success`: a duration (green). */
  tone: 'error' | 'success'
  time: string
  /** `id` of the row, so that the timeline finds it (`message-<id>`). */
  anchorId?: string
  /** Set when a jump (a link, a search result) landed on this call. */
  isHighlighted?: boolean
  /** Compact density: the space above is that of a dense MessageBubble. */
  isDense?: boolean
}

/**
 * The bubble of a call in the conversation.
 *
 * Reads its colours from `theme.vars`, so they follow the dark scheme. The
 * group is named « title, status » for a screen reader.
 *
 * Used by: MessageItem (a message that is a call).
 */
export function CallLine({
  isOwn,
  isVideo,
  direction,
  title,
  status,
  tone,
  time,
  anchorId,
  isHighlighted,
  isDense = false
}: CallLineProps): ReactElement {
  const palette = useTheme().vars.palette

  return (
    <Box
      id={anchorId}
      data-highlighted={isHighlighted ? true : undefined}
      // As MessageBubble: one message at a time for the arrows of the
      // timeline, never a stop of the tab key
      data-message
      tabIndex={-1}
      sx={{
        display: 'flex',
        justifyContent: isOwn ? 'flex-end' : 'flex-start',
        // The row of MessageBubble: same side margin and the space above the
        // first bubble of a group
        px: 2,
        pt: isDense ? 1 : 2
      }}
    >
      <Box
        role="group"
        aria-label={`${title}, ${status}`}
        data-testid="call-line"
        data-own={String(isOwn)}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          maxWidth: 'min(75%, 360px)',
          // Others' bubbles stand after the column of the avatar
          ml: isOwn ? 0 : `${String(AVATAR_SIZE + AVATAR_GAP)}px`,
          px: 2,
          py: 1,
          borderRadius: '16px',
          boxShadow: '0 1px 1px rgba(0, 0, 0, 0.1)',
          // As the bubbles of MessageBubble: opaque
          backgroundColor: isOwn
            ? `color-mix(in srgb, ${palette.primary.main} 12%, ${palette.background.paper})`
            : palette.background.paper
        }}
      >
        <Box
          data-testid={
            isVideo ? 'call-line-icon-video' : 'call-line-icon-audio'
          }
          sx={{ display: 'flex', flexShrink: 0, color: palette.primary.main }}
        >
          <Icon icon={isVideo ? Videocam : CallHandset} size={24} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            variant="body2"
            sx={{ fontWeight: 700, color: palette.text.primary }}
          >
            {title}
          </Typography>
          <Typography
            variant="caption"
            data-testid="call-line-status"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              color: palette[tone].main
            }}
          >
            <Box
              data-testid="call-line-arrow"
              data-direction={direction}
              sx={{ display: 'flex' }}
            >
              <Icon icon={ARROWS[direction]} size={14} />
            </Box>
            {status}
          </Typography>
        </Box>
        <Typography
          variant="caption"
          sx={{
            ...tabularNums,
            color: palette.text.secondary,
            alignSelf: 'flex-end'
          }}
        >
          {time}
        </Typography>
      </Box>
    </Box>
  )
}
