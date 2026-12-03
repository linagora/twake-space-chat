// The corner player of a video (D300, D394): mounted once above the screens,
// so it outlives the message that handed it the video and the room it was in.
import { useRef, useSyncExternalStore, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { CAN_HOVER, CANNOT_HOVER } from '../hover'

export interface MiniVideo {
  src: string
  label: string
  /** Width over height. */
  ratio: number
  /** Where the message left the video, in seconds. */
  time: number
  playing: boolean
  closeLabel: string
}

let current: MiniVideo | null = null
const listeners = new Set<() => void>()
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
/** Hands a video to the corner player; null closes it. */
export function setMiniVideo(next: MiniVideo | null): void {
  current = next
  listeners.forEach(listener => {
    listener()
  })
}

/** Whether the corner player plays this URL now. */
export const isMiniVideoSrc = (src: string): boolean => current?.src === src

export function MiniPlayer(): ReactElement | null {
  const video = useSyncExternalStore(subscribe, () => current)
  const el = useRef<HTMLVideoElement>(null)
  if (!video) return null
  return (
    <Box
      role="dialog"
      aria-label={video.label}
      data-testid="video-mini"
      // A new video is a new box, so its start time is read once
      key={video.src}
      sx={{
        position: 'fixed',
        // Above the composer, at the bottom right of the page
        // and clear of the notch and the home bar (D634; 0 elsewhere)
        inset:
          'auto calc(16px + env(safe-area-inset-right, 0px)) calc(96px + env(safe-area-inset-bottom, 0px)) auto',
        width: 'min(320px, calc(100vw - 32px))',
        aspectRatio: String(video.ratio),
        zIndex: theme => theme.zIndex.drawer + 1,
        borderRadius: 2,
        overflow: 'hidden',
        boxShadow: 8,
        bgcolor: 'common.black',
        [CAN_HOVER]: {
          '&:hover > [data-testid="video-mini-close"]': { opacity: 1 }
        },
        // No hover to reveal it: always shown on a touch screen (D634)
        [CANNOT_HOVER]: {
          '& > [data-testid="video-mini-close"]': { opacity: 1 }
        }
      }}
    >
      <Box
        component="video"
        ref={el}
        src={video.src}
        controls
        playsInline
        aria-label={video.label}
        onLoadedMetadata={() => {
          const v = el.current
          if (!v) return
          v.currentTime = video.time
          if (video.playing) v.play().catch(() => undefined)
        }}
        sx={{ display: 'block', width: '100%', height: '100%' }}
      />
      <Box
        data-testid="video-mini-close"
        sx={{
          position: 'absolute',
          top: 4,
          insetInlineEnd: 4,
          color: 'common.white',
          opacity: 0,
          '&:focus-within': { opacity: 1 }
        }}
      >
        <IconAction
          label={video.closeLabel}
          color="inherit"
          size="small"
          data-testid="video-back"
          onClick={() => {
            setMiniVideo(null)
          }}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Box>
    </Box>
  )
}
