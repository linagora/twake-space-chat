import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { CANNOT_HOVER } from '@/ds/hover'

import { IconAction } from '../IconAction/IconAction'
import { PlayArrow } from '../icons'

export interface VideoPreviewProps {
  poster?: string | null
  width: number
  height: number
  durationLabel: string | null
  playLabel: string
  onOpen: () => void
  isTile?: boolean
}

export function VideoPreview({
  poster = null,
  width,
  height,
  durationLabel,
  playLabel,
  onOpen,
  isTile = false
}: VideoPreviewProps): ReactElement {
  return (
    <Box
      data-testid="video-preview"
      sx={{
        width,
        minWidth: isTile ? 0 : 160,
        maxWidth: '100%',
        mt: isTile ? 0 : 0.5,
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'action.hover'
      }}
    >
      <Box
        data-testid="video-unloaded"
        onClick={onOpen}
        sx={{
          position: 'relative',
          // Without it, min-height widens the box through the ratio for a very wide video.
          width: '100%',
          aspectRatio: `${String(width)} / ${String(height)}`,
          minHeight: isTile ? 0 : 120,
          bgcolor: 'common.black',
          cursor: 'pointer'
        }}
      >
        {poster ? (
          <Box
            component="img"
            src={poster}
            alt=""
            data-testid="video-still"
            sx={{
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: isTile ? 'cover' : 'contain'
            }}
          />
        ) : null}
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none'
          }}
        >
          <IconAction
            label={playLabel}
            size="large"
            data-testid="video-play"
            onClick={event => {
              event.stopPropagation()
              onOpen()
            }}
            sx={{
              pointerEvents: 'auto',
              color: 'common.white',
              bgcolor: 'rgba(0, 0, 0, 0.6)',
              '&:hover': {
                bgcolor: 'rgba(0, 0, 0, 0.8)',
                [CANNOT_HOVER]: { bgcolor: 'rgba(0, 0, 0, 0.6)' }
              }
            }}
          >
            <Icon icon={PlayArrow} />
          </IconAction>
        </Box>
      </Box>
      {durationLabel && !isTile ? (
        <Typography
          variant="caption"
          color="text.secondary"
          component="div"
          sx={{ px: 1, py: 0.5 }}
          data-testid="video-duration"
        >
          {durationLabel}
        </Typography>
      ) : null}
    </Box>
  )
}
