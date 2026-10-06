// Local design system: an image inside a message, at its size shrunk to fit,
// with its place kept while it loads so that the timeline does not jump.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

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
}

export function ImagePreview({
  src,
  alt,
  width,
  height,
  label,
  onClick
}: ImagePreviewProps): ReactElement {
  return (
    <Tooltip
      title={label}
      describeChild
      // No fade: half-faded, it fails the contrast (AA)
      slotProps={{ transition: { timeout: 0 } }}
    >
      <ButtonBase
        data-testid="image-preview"
        aria-label={label}
        onClick={onClick}
        sx={{
          display: 'block',
          width,
          maxWidth: '100%',
          aspectRatio: `${String(width)} / ${String(height)}`,
          mt: 0.5,
          borderRadius: 2,
          overflow: 'hidden'
        }}
      >
        {src ? (
          <Box
            component="img"
            src={src}
            alt={alt}
            sx={{
              display: 'block',
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }}
          />
        ) : (
          <Skeleton variant="rectangular" width="100%" height="100%" />
        )}
      </ButtonBase>
    </Tooltip>
  )
}
