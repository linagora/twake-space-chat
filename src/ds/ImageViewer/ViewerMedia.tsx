import { useState, type ReactElement, type RefObject } from 'react'

import { Box, CircularProgress, Typography } from '@linagora/twake-mui'

import { Loading } from '@/ds/Loading/Loading'

import { type ImageViewerProps } from './ImageViewer'

type Video = NonNullable<ImageViewerProps['video']>

const FIT = {
  display: 'block',
  maxWidth: '100%',
  maxHeight: '100%',
  objectFit: 'contain'
} as const

export function ViewerMedia({
  src,
  alt,
  isDocument,
  video,
  loadingLabel,
  failedLabel,
  player
}: Pick<
  ImageViewerProps,
  'src' | 'alt' | 'video' | 'loadingLabel' | 'failedLabel'
> & {
  isDocument: boolean
  player: RefObject<HTMLVideoElement | null>
}): ReactElement | null {
  if (video?.unplayableLabel) {
    return (
      <Typography sx={{ textAlign: 'center' }}>
        {video.unplayableLabel}
      </Typography>
    )
  }
  if (src === null) return null
  if (video) {
    return (
      <ViewerVideo
        key={src}
        src={src}
        alt={alt}
        video={video}
        loadingLabel={loadingLabel}
        player={player}
      />
    )
  }
  if (src === undefined) return <Loading label={loadingLabel} />
  if (isDocument) {
    return (
      <Box
        component="iframe"
        src={src}
        title={alt}
        data-testid="pdf-viewer-frame"
        sx={{ width: '100%', height: '100%', border: 0 }}
      />
    )
  }
  return <ViewerImage key={src} src={src} alt={alt} failedLabel={failedLabel} />
}

function ViewerImage({
  src,
  alt,
  failedLabel
}: {
  src: string
  alt: string
  failedLabel?: string
}): ReactElement {
  const [isFailed, setIsFailed] = useState(false)
  if (isFailed && failedLabel) {
    return <Typography sx={{ textAlign: 'center' }}>{failedLabel}</Typography>
  }
  return (
    <Box
      component="img"
      src={src}
      alt={alt}
      onError={() => {
        setIsFailed(true)
      }}
      sx={FIT}
    />
  )
}

function ViewerVideo({
  src,
  alt,
  video,
  loadingLabel,
  player
}: {
  src: string | undefined
  alt: string
  video: Video
  loadingLabel: string
  player: RefObject<HTMLVideoElement | null>
}): ReactElement {
  const [isReady, setIsReady] = useState(false)
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%'
      }}
    >
      {src ? (
        <Box
          component="video"
          ref={player}
          src={src}
          poster={video.poster ?? undefined}
          controls
          autoPlay
          playsInline
          aria-label={alt}
          onLoadedData={() => {
            setIsReady(true)
          }}
          onError={event => {
            video.onError(event.currentTarget)
          }}
          sx={FIT}
        />
      ) : video.poster ? (
        <Box component="img" src={video.poster} alt="" sx={FIT} />
      ) : null}
      {isReady ? null : (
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
          <CircularProgress aria-label={loadingLabel} />
        </Box>
      )}
    </Box>
  )
}
