import { type ReactElement, type ReactNode } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Button, Typography, useTheme } from '@linagora/twake-mui'

import { ROW_PADDING_PX, flatContentEdge } from '../MessageBubble/FlatRow'
import { AVATAR_GAP, AVATAR_SIZE } from '../MessageBubble/MessageBubble'
import { CallHandset, Videocam, icon } from '../icons'
import { tabularNums } from '../text'

const ArrowOut = icon('M9 5v2h6.59L4 18.59 5.41 20 17 8.41V15h2V5z')
const ArrowMissed = icon('M19.59 7 12 14.59 6.41 9H11V7H3v8h2v-4.59l7 7 9-9z')
const ArrowIn = icon('M20 5.41 18.59 4 7 15.59V9H5v10h10v-2H8.41z')

const ARROWS = { missed: ArrowMissed, in: ArrowIn, out: ArrowOut }

export interface CallLineProps {
  isOwn: boolean
  isVideo: boolean
  direction: 'missed' | 'in' | 'out'
  title: string
  status: string
  tone: 'error' | 'success' | 'muted'
  time: string
  anchorId?: string
  isHighlighted?: boolean
  isDense?: boolean
  join?: { label: string; onClick: () => void }
  isFlat?: boolean
  children?: ReactNode
}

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

const FLAT_LAYOUT: ThreadLayout = {
  maxWidth: 'min(100%, 420px)',
  slot: { flexBasis: '100%' }
}

const EDGE_LAYOUT: ThreadLayout = {
  maxWidth: 'min(100%, 360px)',
  slot: {
    flexBasis: 'calc(100% + 32px)',
    mx: -2,
    mb: -1,
    overflow: 'hidden',
    borderRadius: '0 0 16px 16px'
  }
}

function threadLayout(isFlat: boolean | undefined): ThreadLayout {
  return isFlat ? FLAT_LAYOUT : EDGE_LAYOUT
}

function cardSide(
  isOwn: boolean,
  isFlat: boolean | undefined
): { justifyContent: string; ml: string | number } {
  if (isFlat) {
    return {
      justifyContent: 'flex-start',
      ml: `${String(flatContentEdge(AVATAR_SIZE) - ROW_PADDING_PX)}px`
    }
  }
  return isOwn
    ? { justifyContent: 'flex-end', ml: 0 }
    : {
        justifyContent: 'flex-start',
        ml: `${String(AVATAR_SIZE + AVATAR_GAP)}px`
      }
}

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
  const side = cardSide(isOwn, isFlat)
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
      data-message
      tabIndex={-1}
      sx={{
        display: 'flex',
        justifyContent: side.justifyContent,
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
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1.5,
          maxWidth: layout.maxWidth,
          ml: side.ml,
          px: 2,
          py: 1,
          borderRadius: '16px',
          boxShadow: '0 1px 1px rgba(0, 0, 0, 0.1)',
          '--bubble-color': bubbleColor,
          backgroundColor: bubbleColor
        }}
      >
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
        <Box sx={[{ '&:empty': { display: 'none' } }, layout.slot]}>
          {children}
        </Box>
      </Box>
    </Box>
  )
}
