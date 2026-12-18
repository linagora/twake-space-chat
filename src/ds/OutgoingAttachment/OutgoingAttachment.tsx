import { type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, CircularProgress, Typography } from '@linagora/twake-mui'

import { CANNOT_HOVER } from '@/ds/hover'

import { IconAction } from '../IconAction/IconAction'
import { flatContentEdge, ROW_PADDING_PX } from '../MessageBubble/FlatRow'
import { AVATAR_SIZE } from '../MessageBubble/MessageBubble'
import { FileNameCut } from '../MiddleCut/MiddleCut'
import { Stack } from '../Stack/Stack'
import { PlayArrow } from '../icons'

export interface OutgoingAttachmentProps {
  kind: 'image' | 'video' | 'file'
  src: string | null
  width: number
  height: number
  name: string
  sizeLabel: string
  progress: number | null
  isFailed: boolean
  labels: {
    sending: string
    cancel: string
    failed: string
    retry: string
    discard: string
  }
  onCancel: () => void
  onRetry: () => void
  onDiscard: () => void
  isStart?: boolean
}

const MIN_SIDE = 112

export const ON_PICTURE = {
  color: 'common.white',
  bgcolor: 'rgba(0, 0, 0, 0.5)',
  '&:hover': {
    bgcolor: 'rgba(0, 0, 0, 0.7)',
    [CANNOT_HOVER]: { bgcolor: 'rgba(0, 0, 0, 0.5)' }
  }
} as const

export function ProgressRing({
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
      sx={kind === 'file' ? undefined : ON_PICTURE}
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
        px: `${String(ROW_PADDING_PX)}px`,
        ...(isStart ? { pl: `${String(flatContentEdge(AVATAR_SIZE))}px` } : {}),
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
