// Local design system: a video inside a message, played in place, at its
// size shrunk to fit, with its place kept while it loads. Candidate for
// twake-ui.
import { useEffect, useRef, type ReactElement } from 'react'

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
  const video = useRef<HTMLVideoElement>(null)
  // Muted loop while on screen, paused off screen; none under reduced motion.
  // Only a `src` already downloaded and decrypted gets here, so no extra fetch
  useEffect(() => {
    const el = video.current
    if (!el || !src || typeof IntersectionObserver === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) el.play().catch(() => undefined)
      else el.pause()
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [src])
  return (
    <Box
      data-testid="video-preview"
      sx={{
        width,
        maxWidth: '100%',
        mt: 0.5,
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'action.hover'
      }}
    >
      <Box sx={{ aspectRatio: `${String(width)} / ${String(height)}` }}>
        {src ? (
          // ponytail: no thumbnail; the browser shows the first frame.
          // Fetch info.thumbnail_* when videos too large to preview matter
          <Box
            component="video"
            ref={video}
            src={src}
            muted
            loop
            playsInline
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
