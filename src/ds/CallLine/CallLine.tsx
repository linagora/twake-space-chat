// Local design system: one call as a bubble of the conversation (Clément,
// 2026-11-13): a bare camera or phone, a bold title, a status under it (a
// red « Missed » or « Canceled », or a green duration, each after an arrow)
// and the time at the right. Own calls stand on the right in the colour of own
// bubbles, the others on the left. It takes its words from its caller; the
// call card of a call thread (2026-11-25) adds its « Join » (`join`) and the
// card of its thread (`children`). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Button, Typography, useTheme } from '@linagora/twake-mui'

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
  /** « Missed », « Canceled », « Ongoing » or a duration. */
  status: string
  /** `error`: nobody answered (red); `success`: a duration or a call that goes on (green); `muted`: a call over that nobody missed. */
  tone: 'error' | 'success' | 'muted'
  time: string
  /** `id` of the row, so that the timeline finds it (`message-<id>`). */
  anchorId?: string
  /** Set when a jump (a link, a search result) landed on this call. */
  isHighlighted?: boolean
  /** Compact density: the space above is that of a dense MessageBubble. */
  isDense?: boolean
  /** « Join » of a call that goes on, before the time; absent: no button. */
  join?: { label: string; onClick: () => void }
  /** « All on the left »: the thread button sits inside the padding of the bubble, as FlatThreadCard expects, and the card is wider (420 px) to hold it. */
  isFlat?: boolean
  /** Under the call, across the bubble: the card of its thread. */
  children?: ReactNode
}

/**
 * « Join » of a call that goes on: the green of the theme, one word on one
 * line. The small twake-mui Button is drawn as twake-mui draws it (36 px
 * high, above the 24 px target of WCAG 2.2); the Box around it carries the
 * layout alone: it never shrinks and its label never wraps, even the long
 * Russian « Присоединиться ». Its static test id names the click in the
 * analytics (`ui_clicked`).
 */
function JoinButton({
  label,
  onClick
}: NonNullable<CallLineProps['join']>): ReactElement {
  return (
    <Box sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
      <Button
        size="small"
        variant="contained"
        color="success"
        data-testid="call-line-join"
        onClick={onClick}
      >
        {label}
      </Button>
    </Box>
  )
}

/**
 * « Join » and the time side by side, one group: it keeps its width, goes to
 * the next line when the title leaves no room, and stands at the end of the
 * line. Without `join` there is no group (the time stays by the title).
 */
function JoinGroup({
  join,
  children
}: {
  join: CallLineProps['join']
  children: ReactNode
}): ReactElement | null {
  if (!join) return null
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        // As tall as the line, so that the time stands at its bottom
        alignSelf: 'stretch',
        gap: 1.5,
        flexShrink: 0,
        marginInlineStart: 'auto'
      }}
    >
      <JoinButton {...join} />
      {children}
    </Box>
  )
}

interface ThreadLayout {
  maxWidth: string
  slot: Record<string, string | number>
}

/**
 * Flat button: its slot stays inside the padding of the bubble, and the card
 * is wider (420 px) so that the button, 356 px on one line in French, fits
 * there. Both cards take the whole column up to their cap, so that in a narrow
 * column the title and the button stay on one line (the card, a flex item,
 * shrinks by the margin of the avatar column).
 */
const FLAT_LAYOUT: ThreadLayout = {
  maxWidth: 'min(100%, 420px)',
  slot: { flexBasis: '100%' }
}

/** Edge-to-edge row card: its slot runs out to the edges and the round foot. */
const EDGE_LAYOUT: ThreadLayout = {
  maxWidth: 'min(100%, 360px)',
  slot: {
    // The width of the bubble plus the two paddings it covers
    flexBasis: 'calc(100% + 32px)',
    mx: -2,
    mb: -1,
    overflow: 'hidden',
    borderRadius: '0 0 16px 16px'
  }
}

/** Card width and thread slot style: flat button or edge-to-edge row card. */
function threadLayout(isFlat: boolean | undefined): ThreadLayout {
  return isFlat ? FLAT_LAYOUT : EDGE_LAYOUT
}

/** The colour of the status line: `muted` is the grey of secondary text. */
function statusColor(
  palette: {
    text: { secondary: string }
    success: { main: string }
    error: { main: string }
  },
  tone: CallLineProps['tone']
): string {
  return tone === 'muted' ? palette.text.secondary : palette[tone].main
}

/**
 * The bubble of a call in the conversation.
 *
 * Reads its colours from `theme.vars`, so they follow the dark scheme. The
 * group is named « title, status » for a screen reader.
 *
 * Used by: CallMessage (a message that is a call, or the root of a call
 * thread).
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
  isDense = false,
  join,
  isFlat,
  children
}: CallLineProps): ReactElement {
  const palette = useTheme().vars.palette
  const layout = threadLayout(isFlat)
  // As the bubbles of MessageBubble: opaque
  const bubbleColor = isOwn
    ? `color-mix(in srgb, ${palette.primary.main} 12%, ${palette.background.paper})`
    : palette.background.paper

  const timeEl = (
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
  )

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
          // The card of the thread takes a line of its own, under the call
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1.5,
          maxWidth: layout.maxWidth,
          // Others' bubbles stand after the column of the avatar
          ml: isOwn ? 0 : `${String(AVATAR_SIZE + AVATAR_GAP)}px`,
          px: 2,
          py: 1,
          borderRadius: '16px',
          boxShadow: '0 1px 1px rgba(0, 0, 0, 0.1)',
          // As MessageBubble: the ring of the faces of the thread row takes it
          '--bubble-color': bubbleColor,
          backgroundColor: bubbleColor
        }}
      >
        {/* Two groups so that, in a narrow column, the title keeps its width
            and « Join » with the time go together to the next line, at the end;
            a title longer than a whole line still wraps (`minWidth: 0`).
            Without « Join » the time stays on the title's line: a wrapped
            title costs less height than a line for the time alone */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            flex: '1 1 auto',
            minWidth: 0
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
                color: statusColor(palette, tone)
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
          {join ? null : timeEl}
        </Box>
        <JoinGroup join={join}>{timeEl}</JoinGroup>
        {/* Its own line under the call, as the thread slot of MessageBubble:
            the edge-to-edge row card runs out to the edges (16 px of padding)
            and down to the round foot, so that the line above the row runs
            across; the flat button (`isFlat`) stays inside the padding; without
            a thread it takes no space */}
        <Box sx={[{ '&:empty': { display: 'none' } }, layout.slot]}>
          {children}
        </Box>
      </Box>
    </Box>
  )
}
