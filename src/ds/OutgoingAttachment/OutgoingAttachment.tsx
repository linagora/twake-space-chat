// Local design system: a file the user is sending, shown at once at the end
// of the timeline from the file itself (an image, the first frame of a video,
// or the name and size of any other file), under a ring of its upload with
// its percentage and a button to stop it, until the message arrives. One
// that failed offers to try again or to drop it. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, CircularProgress, Typography } from '@linagora/twake-mui'

import { CANNOT_HOVER } from '@/ds/hover'

import { IconAction } from '../IconAction/IconAction'
import { AVATAR_SIZE } from '../MessageBubble/MessageBubble'
import { FileNameCut } from '../MiddleCut/MiddleCut'
import { Stack } from '../Stack/Stack'
import { PlayArrow } from '../icons'

export interface OutgoingAttachmentProps {
  kind: 'image' | 'video' | 'file'
  /** An object URL of the file; null for a file shown by its name. */
  src: string | null
  /** The box of an image or a video, the size of the message it becomes. */
  width: number
  height: number
  name: string
  /** « 2.4 MB ». */
  sizeLabel: string
  /** 0 to 100 of the file going up, null before the first byte. */
  progress: number | null
  isFailed: boolean
  labels: {
    /** « Sending the file… ». */
    sending: string
    cancel: string
    /** « Not sent. ». */
    failed: string
    retry: string
    discard: string
  }
  onCancel: () => void
  onRetry: () => void
  onDiscard: () => void
  /** « All on the left »: stands at the left edge of a flat row's content. */
  isStart?: boolean
}

// Left edge of the content of a flat row: its padding (MessageBubble `px: 2`,
// 16 px) + the avatar column (AVATAR_SIZE of MessageBubble) + the gap of
// FlatColumn (`gap: 1`, 8 px).
const ROW_PADDING = 16
const FLAT_CONTENT_EDGE = ROW_PADDING + AVATAR_SIZE + 8

// Room for the ring and the button over the picture
const MIN_SIDE = 112

/** The ring of the upload, its percentage inside. */
function ProgressRing({
  progress,
  label,
  size
}: {
  progress: number | null
  label: string
  size: number
}): ReactElement {
  return (
    <Box sx={{ position: 'relative', display: 'inline-flex' }}>
      <CircularProgress
        variant={progress === null ? 'indeterminate' : 'determinate'}
        value={progress ?? undefined}
        size={size}
        aria-label={label}
        data-testid="outgoing-progress"
      />
      {progress === null ? null : (
        <Typography
          variant="caption"
          aria-hidden
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            fontWeight: 600
          }}
        >
          {`${String(progress)}%`}
        </Typography>
      )}
    </Box>
  )
}

export function OutgoingAttachment({
  kind,
  src,
  width,
  height,
  name,
  sizeLabel,
  progress,
  isFailed,
  labels,
  onCancel,
  onRetry,
  onDiscard,
  isStart = false
}: OutgoingAttachmentProps): ReactElement {
  const cancel = isFailed ? null : (
    <IconAction
      label={labels.cancel}
      size="small"
      data-testid="outgoing-cancel"
      onClick={onCancel}
      sx={
        kind === 'file'
          ? undefined
          : {
              color: 'common.white',
              bgcolor: 'rgba(0, 0, 0, 0.5)',
              '&:hover': {
                bgcolor: 'rgba(0, 0, 0, 0.7)',
                [CANNOT_HOVER]: { bgcolor: 'rgba(0, 0, 0, 0.5)' }
              }
            }
      }
    >
      <Icon icon={Cross} />
    </IconAction>
  )
  const ring = isFailed ? null : (
    <ProgressRing
      progress={progress}
      label={labels.sending}
      size={kind === 'file' ? 40 : 56}
    />
  )
  return (
    <Box
      data-testid="outgoing-attachment"
      data-kind={kind}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: isStart ? 'flex-start' : 'flex-end',
        gap: 0.5,
        // px, not spacing units: the spec reads a computed length
        px: `${String(ROW_PADDING)}px`,
        ...(isStart ? { pl: `${String(FLAT_CONTENT_EDGE)}px` } : {}),
        py: 0.5
      }}
    >
      {kind === 'file' || !src ? (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            maxWidth: '70%',
            p: 1,
            borderRadius: 2,
            bgcolor: 'action.hover'
          }}
        >
          {ring}
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap>
              <FileNameCut name={name} />
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {sizeLabel}
            </Typography>
          </Box>
          {cancel}
        </Box>
      ) : (
        <Box
          sx={{
            position: 'relative',
            // ponytail: a tiny picture grows to hold its ring and button,
            // then shrinks to its size once sent
            width: Math.max(width, MIN_SIDE),
            height: Math.max(height, MIN_SIDE),
            maxWidth: '70%',
            borderRadius: 2,
            overflow: 'hidden',
            bgcolor: 'action.hover'
          }}
        >
          <Box
            component={kind === 'video' ? 'video' : 'img'}
            src={src}
            // The first frame of a video, muted and never played here
            {...(kind === 'video'
              ? { muted: true, playsInline: true, preload: 'metadata' }
              : { alt: '' })}
            aria-hidden
            sx={{
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: isFailed ? 1 : 0.6
            }}
          />
          {kind === 'video' ? (
            <Box
              component={PlayArrow}
              sx={{
                position: 'absolute',
                insetInlineStart: 8,
                bottom: 8,
                width: 28,
                fill: theme => theme.vars.palette.common.white,
                filter: 'drop-shadow(0 0 4px rgba(0, 0, 0, 0.6))'
              }}
            />
          ) : null}
          {ring ? (
            <Box
              sx={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                placeItems: 'center',
                color: 'common.white',
                '& .MuiTypography-root': {
                  color: 'common.white',
                  textShadow: '0 0 4px rgba(0, 0, 0, 0.8)'
                }
              }}
            >
              {ring}
            </Box>
          ) : null}
          {cancel ? (
            <Box sx={{ position: 'absolute', top: 4, insetInlineEnd: 4 }}>
              {cancel}
            </Box>
          ) : null}
        </Box>
      )}
      {isFailed ? (
        <Stack
          direction="row"
          align="center"
          gap={1}
          data-testid="outgoing-failed"
        >
          <Typography variant="caption" color="error" role="alert">
            {labels.failed}
          </Typography>
          <Button size="small" data-testid="outgoing-retry" onClick={onRetry}>
            {labels.retry}
          </Button>
          <Button
            size="small"
            color="error"
            data-testid="outgoing-discard"
            onClick={onDiscard}
          >
            {labels.discard}
          </Button>
        </Stack>
      ) : null}
    </Box>
  )
}
