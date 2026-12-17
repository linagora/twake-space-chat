import { useState, type ReactElement } from 'react'

import {
  Box,
  ButtonBase,
  Skeleton,
  Tooltip,
  Typography
} from '@linagora/twake-mui'

export interface ImagePreviewProps {
  src: string | null
  alt: string
  width: number
  height: number
  label: string
  onClick: () => void
  failedLabel?: string
  isFlush?: boolean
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
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const isFailed = failedSrc !== null && failedSrc === src
  return (
    <Tooltip
      title={label}
      describeChild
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
