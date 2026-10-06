// Local design system: a video inside a message, played in place, at its
// size shrunk to fit, with its place kept while it loads. Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Box, Skeleton, Typography } from '@linagora/twake-mui'

export interface VideoPreviewProps {
  /** Null while loading. */
  src: string | null
  width: number
  height: number
  /** « Video clip.mp4 ». */
  label: string
  /** « 0:05 », or null when the sender did not say. */
  durationLabel: string | null
}

export function VideoPreview({
  src,
  width,
  height,
  label,
  durationLabel
}: VideoPreviewProps): ReactElement {
  return (
    <Box
      data-testid="video-preview"
      sx={{
        width,
        maxWidth: '100%',
        mt: 0.5,
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'var(--mui-palette-action-hover)'
      }}
    >
      <Box sx={{ aspectRatio: `${String(width)} / ${String(height)}` }}>
        {src ? (
          // ponytail: no thumbnail; the browser shows the first frame.
          // Fetch info.thumbnail_* when videos too large to preview matter
          <Box
            component="video"
            src={src}
            controls
            preload="metadata"
            aria-label={label}
            sx={{ display: 'block', width: '100%', height: '100%' }}
          />
        ) : (
          <Skeleton variant="rectangular" width="100%" height="100%" />
        )}
      </Box>
      {durationLabel ? (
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
