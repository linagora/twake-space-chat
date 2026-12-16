// Local design system: the tile of a video inside a message (D525, D587):
// its still (or a dark box), a play button and its duration. It never plays
// here: a press opens the viewer, where it plays. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { CANNOT_HOVER } from '@/ds/hover'

import { IconAction } from '../IconAction/IconAction'
import { PlayArrow } from '../icons'

export interface VideoPreviewProps {
  /** A still of the video; null shows a dark box. */
  poster?: string | null
  width: number
  height: number
  /** « 0:05 », or null when the sender did not say. */
  durationLabel: string | null
  /** « Play clip.mp4 ». */
  playLabel: string
  /** A press on the tile or on play: the caller opens the viewer. */
  onOpen: () => void
  /** In a tile of an album: fills its tile, no margin, no duration under it. */
  isTile?: boolean
}

/**
 * The tile of a video message.
 *
 * How it works: a box at the size of the video, shrunk to fit, with the
 * still and a play button over it; the whole box opens the viewer, the play
 * button is its keyboard control. Nothing is downloaded but the still.
 *
 * Used by: MessageItem.
 */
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
              // The box around opens it too: once is enough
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
