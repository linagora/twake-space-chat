// Local design system: a video inside a message, played in place, at its
// size shrunk to fit, with its place kept while it loads. It can also be a
// small floating player (compact, handed to the MiniPlayer above the screens
// so that it stays while the chat scrolls or changes), a larger one over a
// dimmed page (expanded) or the whole screen: the same <video> in the three
// of the message, only its box changes, so the position and the play state
// are kept. Candidate for twake-ui.
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, Skeleton, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { Fullscreen, OpenInFull, PictureInPicture, PlayArrow } from '../icons'
import { setMiniVideo } from './MiniPlayer'

type Size = 'inline' | 'expanded' | 'full'
// What the user asked for before the file was there
type Wish = 'play' | 'compact' | 'expand' | 'full'

export interface VideoPreviewProps {
  /** Null while loading, or until the user asks for it (`onRequest`). */
  src: string | null
  /**
   * Asks for the file: called by the first press on play, compact, expand or
   * full screen. Without it, a null `src` is a file on its way.
   */
  onRequest?: () => void
  /** A still of the video, shown with a play button until `src` comes. */
  poster?: string | null
  width: number
  height: number
  /** « Video clip.mp4 ». */
  label: string
  /** « 0:05 », or null when the sender did not say. */
  durationLabel: string | null
  labels: {
    /** « Play clip.mp4 ». */
    play: string
    compact: string
    expand: string
    fullscreen: string
    back: string
  }
  /** The browser cannot play it (a codec it lacks): the caller shows the file instead. */
  onError?: () => void
  /** What the video has to say, and the one thing to do about it. */
  banner?: { message: string; actionLabel: string; onAction: () => void }
}

export function VideoPreview({
  src,
  onRequest,
  poster: still = null,
  width,
  height,
  label,
  durationLabel,
  labels,
  onError,
  banner
}: VideoPreviewProps): ReactElement {
  const video = useRef<HTMLVideoElement>(null)
  const box = useRef<HTMLDivElement>(null)
  // The frame shown when the player left the message, kept in its place
  const poster = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<Size>('inline')
  // The shimmer stays until the browser has the first frame
  const [isReady, setIsReady] = useState(false)
  // Where closing the compact, expanded or full player goes back to
  const [previous, setPrevious] = useState<Size>('inline')
  const goTo = (next: Size): void => {
    if (size === 'inline') drawPoster(video.current, poster.current)
    setPrevious(size)
    setSize(next)
  }
  // The video goes on in the corner, from where it was; the message shows it again
  const fold = (): void => {
    const el = video.current
    if (!el || !src) return
    if (size === 'inline') drawPoster(el, poster.current)
    setMiniVideo({
      src,
      label,
      ratio: width / height,
      time: el.currentTime,
      playing: !el.paused,
      closeLabel: labels.back
    })
    el.pause()
    setSize('inline')
    setPrevious('inline')
  }
  // Before the file: a press asks for it, then does its job once it is there
  const [isRequested, setIsRequested] = useState(false)
  const [wish, setWish] = useState<Wish | null>(null)
  const isWaiting = src === null && onRequest !== undefined && !isRequested
  const ask = (next: Wish): void => {
    setWish(next)
    setIsRequested(true)
    onRequest?.()
  }
  useEffect(() => {
    if (!src || !wish) return
    setWish(null)
    if (wish === 'play') video.current?.play().catch(() => undefined)
    else if (wish === 'compact') fold()
    else goTo(wish === 'expand' ? 'expanded' : 'full')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Runs once the file is there
  }, [src, wish])
  const goBack = (): void => {
    setSize(previous)
    setPrevious('inline')
  }
  // The whole screen is the Fullscreen API on the box, with a fixed box as
  // its fallback; leaving it by Escape comes back through the event
  useEffect(() => {
    const el = box.current
    if (!el || size !== 'full') return
    el.requestFullscreen().catch(() => undefined)
    const onChange = (): void => {
      if (!document.fullscreenElement) {
        setSize(previous)
        setPrevious('inline')
      }
    }
    el.addEventListener('fullscreenchange', onChange)
    return () => {
      el.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement === el)
        document.exitFullscreen().catch(() => undefined)
    }
  }, [size, previous])
  useEffect(() => {
    if (size !== 'expanded' && size !== 'full') return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setSize(previous)
      setPrevious('inline')
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [size, previous])
  // The button pressed goes with the bar it was in: the box takes the focus
  const isFirstSize = useRef(true)
  useEffect(() => {
    if (isFirstSize.current) isFirstSize.current = false
    else box.current?.focus()
  }, [size])
  const isInline = size === 'inline'
  // Played only by the user (D366): paused when it leaves the screen, never
  // started when it comes back, so scrolling never plays it, nor its sound
  useEffect(() => {
    const el = video.current
    if (!el || !src || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry && !entry.isIntersecting) el.pause()
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [src])
  const ratio = width / height
  const bar = (
    <Box
      sx={{
        position: 'absolute',
        top: 0,
        insetInline: 0,
        zIndex: 1,
        display: 'flex',
        justifyContent: 'flex-end',
        gap: 0.5,
        p: 0.5,
        color: 'common.white',
        background: 'linear-gradient(rgba(0, 0, 0, 0.6), transparent)',
        // Inline, the buttons wait for the pointer or the keyboard
        ...(isInline && {
          opacity: 0,
          '@media (hover: none)': { opacity: 1 },
          '&:focus-within': { opacity: 1 }
        })
      }}
      data-testid="video-player-bar"
    >
      <IconAction
        label={labels.compact}
        color="inherit"
        size="small"
        data-testid="video-compact"
        onClick={
          src
            ? fold
            : () => {
                ask('compact')
              }
        }
      >
        <Icon icon={PictureInPicture} />
      </IconAction>
      {size !== 'expanded' ? (
        <IconAction
          label={labels.expand}
          color="inherit"
          size="small"
          data-testid="video-expand"
          onClick={() => {
            if (src) goTo('expanded')
            else ask('expand')
          }}
        >
          <Icon icon={OpenInFull} />
        </IconAction>
      ) : null}
      {size !== 'full' ? (
        <IconAction
          label={labels.fullscreen}
          color="inherit"
          size="small"
          data-testid="video-fullscreen"
          onClick={() => {
            if (src) goTo('full')
            else ask('full')
          }}
        >
          <Icon icon={Fullscreen} />
        </IconAction>
      ) : null}
      {isInline ? null : (
        <IconAction
          label={labels.back}
          color="inherit"
          size="small"
          data-testid="video-back"
          onClick={goBack}
        >
          <Icon icon={Cross} />
        </IconAction>
      )}
    </Box>
  )
  return (
    <Box
      data-testid="video-preview"
      sx={{
        width,
        // A tiny video still holds its four buttons, inside the bubble
        minWidth: 160,
        maxWidth: '100%',
        mt: 0.5,
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'action.hover'
      }}
    >
      {/* Its place in the message stays while the player is out of it */}
      <Box
        sx={{
          position: 'relative',
          aspectRatio: `${String(width)} / ${String(height)}`,
          // A flat video still keeps its buttons clear of the native
          // controls: the frame grows, the video stays centred on black
          minHeight: 120
        }}
      >
        <Box
          component="canvas"
          ref={poster}
          aria-hidden
          data-testid="video-poster"
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            bgcolor: 'common.black',
            visibility: isInline ? 'hidden' : 'visible'
          }}
        />
        {size === 'expanded' ? (
          <Box
            data-testid="video-backdrop"
            onClick={goBack}
            sx={{
              position: 'fixed',
              inset: 0,
              zIndex: theme => theme.zIndex.modal,
              bgcolor: 'rgba(0, 0, 0, 0.7)'
            }}
          />
        ) : null}
        {isWaiting ? (
          <Box
            data-testid="video-unloaded"
            sx={{
              position: 'absolute',
              inset: 0,
              bgcolor: 'common.black',
              '&:hover > [data-testid="video-player-bar"]': { opacity: 1 }
            }}
          >
            {still ? (
              <Box
                component="img"
                src={still}
                alt=""
                data-testid="video-still"
                sx={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain'
                }}
              />
            ) : null}
            {bar}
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
                label={labels.play}
                size="large"
                data-testid="video-play"
                onClick={() => {
                  ask('play')
                }}
                sx={{
                  pointerEvents: 'auto',
                  color: 'common.white',
                  bgcolor: 'rgba(0, 0, 0, 0.6)',
                  '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.8)' }
                }}
              >
                <Icon icon={PlayArrow} />
              </IconAction>
            </Box>
          </Box>
        ) : null}
        {src ? (
          <Box
            ref={box}
            tabIndex={-1}
            role={isInline ? undefined : 'dialog'}
            aria-label={isInline ? undefined : label}
            data-testid="video-box"
            data-size={size}
            sx={{
              position: isInline ? 'relative' : 'fixed',
              width: '100%',
              height: '100%',
              outline: 'none',
              bgcolor: 'common.black',
              '&:hover > [data-testid="video-player-bar"]': { opacity: 1 },
              ...(size === 'expanded' && {
                inset: 0,
                m: 'auto',
                width: `min(90vw, calc(85vh * ${String(ratio)}))`,
                height: 'auto',
                aspectRatio: String(ratio),
                zIndex: theme => theme.zIndex.modal + 1,
                borderRadius: 2,
                overflow: 'hidden'
              }),
              ...(size === 'full' && {
                inset: 0,
                zIndex: theme => theme.zIndex.modal + 1
              })
            }}
          >
            <Box
              component="video"
              ref={video}
              src={src}
              playsInline
              controls
              preload="metadata"
              onLoadedData={() => {
                setIsReady(true)
              }}
              onError={onError}
              aria-label={label}
              sx={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'contain'
              }}
            />
            {bar}
            {banner ? (
              <Box
                role="status"
                data-testid="video-banner"
                sx={{
                  position: 'absolute',
                  // Under the bar, clear of the controls at the bottom
                  top: isInline ? 40 : 44,
                  insetInline: 8,
                  zIndex: 1,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                  px: 1.5,
                  py: 0.5,
                  borderRadius: 2,
                  color: 'common.white',
                  bgcolor: 'rgba(0, 0, 0, 0.75)'
                }}
              >
                <Typography variant="body2" sx={{ flex: '1 1 8rem' }}>
                  {banner.message}
                </Typography>
                <Button
                  size="small"
                  variant="contained"
                  onClick={banner.onAction}
                >
                  {banner.actionLabel}
                </Button>
              </Box>
            ) : null}
          </Box>
        ) : null}
        {isReady || isWaiting ? null : (
          <Skeleton
            variant="rectangular"
            animation="wave"
            width="100%"
            height="100%"
            data-testid="video-shimmer"
            sx={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
          />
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

/** The frame the video shows now, drawn on the canvas; nothing before it has one. */
function drawPoster(
  video: HTMLVideoElement | null,
  canvas: HTMLCanvasElement | null
): void {
  if (!video || !canvas || video.videoWidth === 0) return
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d')?.drawImage(video, 0, 0)
}
