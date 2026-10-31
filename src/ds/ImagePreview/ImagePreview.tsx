// Local design system: an image inside a message, at its size shrunk to fit,
// with its place kept while it loads so that the timeline does not jump.
// Candidate for twake-ui.
import { useState, type ReactElement } from 'react'

import { Box, ButtonBase, Skeleton, Tooltip } from '@linagora/twake-mui'

export interface ImagePreviewProps {
  /** Null while loading. */
  src: string | null
  alt: string
  width: number
  height: number
  /** « Open photo.png ». */
  label: string
  onClick: () => void
  /** No margin above: a tile of an album, whose grid spaces them. */
  isFlush?: boolean
}

export function ImagePreview({
  src,
  alt,
  width,
  height,
  label,
  onClick,
  isFlush = false
}: ImagePreviewProps): ReactElement {
  const [isLoaded, setIsLoaded] = useState(false)
  return (
    <Tooltip title={label} describeChild>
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
        {src ? (
          <Box
            component="img"
            loading="lazy"
            decoding="async"
            src={src}
            alt={alt}
            onLoad={() => {
              setIsLoaded(true)
            }}
            sx={{
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }}
          />
        ) : null}
        {isLoaded ? null : (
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
