// Local design system: what the full-screen viewer shows in its middle,
// and the loader while it comes. Split from ImageViewer for its size.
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

/**
 * What the viewer shows: the video, the PDF, the image, why a video cannot
 * play, a loader while the file downloads (`src` undefined), or nothing
 * when it cannot be shown (`src` null).
 *
 * How it works: a pure choice on the props. A video goes to `ViewerVideo`,
 * keyed by its `src`: React gives a new video a fresh « first frame not
 * there yet » state, with no Effect to reset it.
 *
 * Used by: ImageViewer.
 */
export function ViewerMedia({
  src,
  alt,
  isDocument,
  video,
  loadingLabel,
  failedLabel,
  onImageError,
  showUnavailable,
  player
}: Pick<
  ImageViewerProps,
  'src' | 'alt' | 'video' | 'loadingLabel' | 'failedLabel' | 'onImageError'
> & {
  isDocument: boolean
  showUnavailable: boolean
  player: RefObject<HTMLVideoElement | null>
}): ReactElement | null {
  if (video?.unplayableLabel) {
    return (
      <Typography sx={{ textAlign: 'center' }}>
        {video.unplayableLabel}
      </Typography>
    )
  }
  // A failed file: no endless loader (a video says why above)
  if (src === null) {
    return showUnavailable && failedLabel ? (
      <ImageFailure label={failedLabel} />
    ) : null
  }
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
    // No sandbox: the browser shows no PDF in a sandboxed frame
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
  return (
    <ViewerImage
      key={src}
      src={src}
      alt={alt}
      failedLabel={failedLabel}
      onImageError={onImageError}
    />
  )
}

/** A picture; its notice instead when the browser cannot draw it. */
function ViewerImage({
  src,
  alt,
  failedLabel,
  onImageError
}: Pick<ImageViewerProps, 'alt' | 'failedLabel' | 'onImageError'> & {
  src: string
}): ReactElement {
  const [isFailed, setIsFailed] = useState(false)
  if (isFailed && failedLabel) {
    return <ImageFailure label={failedLabel} />
  }
  return (
    <Box
      component="img"
      src={src}
      alt={alt}
      onError={event => {
        onImageError?.(event.currentTarget.src)
        setIsFailed(true)
      }}
      sx={FIT}
    />
  )
}

function ImageFailure({ label }: { label: string }): ReactElement {
  return (
    <Typography role="alert" sx={{ textAlign: 'center' }}>
      {label}
    </Typography>
  )
}

/**
 * A video and its still: the still (`poster`) while the file downloads and
 * until the first frame, a loader over it until `loadeddata` fires.
 * Keyed by `src` in ViewerMedia, so the ready state is that video's alone.
 */
function ViewerVideo({
  src,
  alt,
  video,
  loadingLabel,
  player
}: {
  /** Undefined while the file downloads. */
  src: string | undefined
  alt: string
  video: Video
  loadingLabel: string
  player: RefObject<HTMLVideoElement | null>
}): ReactElement {
  const [isReady, setIsReady] = useState(false)
  return (
    // The whole middle area, so the video keeps its fit (FIT resolves its
    // percentages against it) and the loader, centred in it, sits on the
    // centre of the video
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
        // Decorative: the name of the video is the title of the dialog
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
            // The controls of the video stay usable under it
            pointerEvents: 'none'
          }}
        >
          <CircularProgress aria-label={loadingLabel} />
        </Box>
      )}
    </Box>
  )
}
