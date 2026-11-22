// Local design system: an image inside a message, at its size shrunk to fit,
// with its place kept while it loads so that the timeline does not jump.
// Candidate for twake-ui.
import { useState, type ReactElement } from 'react'

import {
  Box,
  ButtonBase,
  Skeleton,
  Tooltip,
  Typography
} from '@linagora/twake-mui'

export interface ImagePreviewProps {
  /** Null while loading. */
  src: string | null
  alt: string
  width: number
  height: number
  /** « Open photo.png ». */
  label: string
  onClick: () => void
  /** Said in place of the picture when the browser cannot draw it (a TIFF). */
  failedLabel?: string
  /** No margin above: a tile of an album, whose grid spaces them. */
  isFlush?: boolean
  /** Its name below it, never flipped on top: an album tile, whose quick
   * reactions float above it. */
  isTipBelow?: boolean
}

export function ImagePreview({
  src,
  alt,
  width,
  height,
  label,
  onClick,
  failedLabel,
  isFlush = false,
  isTipBelow = false
}: ImagePreviewProps): ReactElement {
  const [isLoaded, setIsLoaded] = useState(false)
  // The source the <img> failed on, not a flag: a new source (the file,
  // after its thumbnail failed) is tried, with no Effect to reset it
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const isFailed = failedSrc !== null && failedSrc === src
  return (
    <Tooltip
      title={label}
      describeChild
      // Undefined keeps the theme's: on top, flipped below where it has no
      // room. Below, it stays there even without room
      placement={isTipBelow ? 'bottom' : undefined}
      slotProps={{
        popper: { modifiers: [{ name: 'flip', enabled: !isTipBelow }] }
      }}
    >
      <ButtonBase
        data-testid="image-preview"
        aria-label={label}
        onClick={onClick}
        sx={{
          display: 'block',
          position: 'relative',
          width,
          maxWidth: '100%',
          aspectRatio: `${String(width)} / ${String(height)}`,
          mt: isFlush ? 0 : 0.5,
          borderRadius: 2,
          overflow: 'hidden'
        }}
      >
        {isFailed ? (
          <Typography variant="body2" sx={{ p: 1 }}>
            {failedLabel}
          </Typography>
        ) : src ? (
          <Box
            component="img"
            loading="lazy"
            decoding="async"
            src={src}
            alt={alt}
            onLoad={() => {
              setIsLoaded(true)
            }}
            onError={() => {
              setFailedSrc(src)
            }}
            sx={{
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }}
          />
        ) : null}
        {isLoaded || isFailed ? null : (
          <Skeleton
            variant="rectangular"
            animation="wave"
            width="100%"
            height="100%"
            sx={{ position: 'absolute', inset: 0 }}
          />
        )}
      </ButtonBase>
    </Tooltip>
  )
}
