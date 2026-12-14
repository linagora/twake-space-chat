// Local design system: an audio file of the timeline (not a voice message):
// play or pause, a slider to seek, the time, the speed and the download.
// Candidate for twake-ui.
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Download, Icon } from '@linagora/twake-icons'
import { Box, Button, Slider, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { Pause, PlayArrow } from '../icons'
import { playAlone } from '../playAlone'
import { tabularNums } from '../text'

export interface AudioPlayerProps {
  /** The sound, as a URL; null while it loads. */
  src: string | null
  /** In milliseconds, as the sender said; 0 when unknown. */
  duration: number
  playLabel: string
  pauseLabel: string
  /** Names the slider: « Position ». */
  positionLabel: string
  /** Names the speed button: « Speed ». */
  speedLabel: string
  downloadLabel: string
  /** « 0:12 » for a number of milliseconds. */
  formatTime: (milliseconds: number) => string
  onPlay?: () => void
  /** The browser could not play the sound. */
  onPlayFailed?: () => void
  onDownload: () => void
}

/** The speeds of the Flutter client, in the order its button turns. */
const SPEEDS = [1, 1.5, 2, 0.5] as const

export function AudioPlayer({
  src,
  duration,
  playLabel,
  pauseLabel,
  positionLabel,
  speedLabel,
  downloadLabel,
  formatTime,
  onPlay,
  onPlayFailed,
  onDownload
}: AudioPlayerProps): ReactElement {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [total, setTotal] = useState(duration)
  const [speedIndex, setSpeedIndex] = useState(0)
  const speed = SPEEDS[speedIndex]

  useEffect(() => {
    if (!src) return
    const element = new Audio(src)
    element.preload = 'metadata'
    const handlers: Record<string, () => void> = {
      timeupdate: () => {
        setPosition(element.currentTime * 1000)
      },
      play: () => {
        setIsPlaying(true)
      },
      pause: () => {
        setIsPlaying(false)
      },
      ended: () => {
        setIsPlaying(false)
        setPosition(0)
      },
      loadedmetadata: () => {
        if (duration === 0 && Number.isFinite(element.duration)) {
          setTotal(element.duration * 1000)
        }
      }
    }
    for (const [name, handler] of Object.entries(handlers)) {
      element.addEventListener(name, handler)
    }
    audio.current = element
    return () => {
      element.pause()
      for (const [name, handler] of Object.entries(handlers)) {
        element.removeEventListener(name, handler)
      }
      audio.current = null
    }
  }, [src, duration])

  const toggle = (): void => {
    const element = audio.current
    if (!element) return
    if (element.paused) {
      playAlone(element, () => {
        // The element may not tell its pause: the button goes back to « Play »
        setIsPlaying(false)
        onPlayFailed?.()
      })
      onPlay?.()
    } else {
      element.pause()
    }
  }
  const turnSpeed = (): void => {
    const next = (speedIndex + 1) % SPEEDS.length
    setSpeedIndex(next)
    if (audio.current) audio.current.playbackRate = SPEEDS[next] ?? 1
  }

  return (
    <Box
      data-testid="audio-player"
      sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}
    >
      <IconAction
        label={isPlaying ? pauseLabel : playLabel}
        disabled={!src}
        data-testid="audio-play"
        onClick={toggle}
      >
        <Icon icon={isPlaying ? Pause : PlayArrow} />
      </IconAction>
      <Slider
        size="small"
        aria-label={positionLabel}
        min={0}
        max={Math.max(total, 1)}
        value={Math.min(position, Math.max(total, 1))}
        getAriaValueText={value => formatTime(value)}
        disabled={!src}
        data-testid="audio-position"
        sx={{ minWidth: 120, flex: 1 }}
        onChange={(_, value) => {
          const next = typeof value === 'number' ? value : value[0]
          setPosition(next)
          if (audio.current) audio.current.currentTime = next / 1000
        }}
      />
      <Typography
        variant="caption"
        color="text.secondary"
        data-testid="audio-time"
        // Ticks while it plays: the slider beside it keeps its length
        sx={tabularNums}
      >
        {formatTime(isPlaying || position > 0 ? position : total)}
      </Typography>
      <Button
        size="small"
        aria-label={`${speedLabel} ${String(speed)}×`}
        disabled={!src}
        data-testid="audio-speed"
        onClick={turnSpeed}
      >
        {`${String(speed)}×`}
      </Button>
      <IconAction
        label={downloadLabel}
        data-testid="audio-download"
        onClick={onDownload}
      >
        <Icon icon={Download} />
      </IconAction>
    </Box>
  )
}
