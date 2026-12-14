// Local design system: a voice message in the timeline (D54): play or pause,
// and its waveform as the progress bar, which seeks with a click or the
// arrows. Candidate for twake-ui.
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement
} from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { hasCommandModifier } from '../commandModifier'
import { CANNOT_HOVER } from '../hover'
import { Pause, PlayArrow } from '../icons'
import { playAlone } from '../playAlone'
import { tabularNums } from '../text'

export interface VoicePlayerProps {
  /** The sound, as a URL; null while it loads. */
  src: string | null
  /** In milliseconds, as the sender said; 0 when unknown. */
  duration: number
  /** Heights of the bars, from 0 to 1. */
  bars: readonly number[]
  playLabel: string
  pauseLabel: string
  /** Names the waveform, which is a slider: « Position ». */
  positionLabel: string
  /** « 0:12 » for a number of milliseconds. */
  formatTime: (milliseconds: number) => string
  onPlay?: () => void
  /** The browser could not play the sound. */
  onPlayFailed?: () => void
}

/** What an arrow key moves, in milliseconds. */
const STEP_MS = 5000

export function VoicePlayer({
  src,
  duration,
  bars,
  playLabel,
  pauseLabel,
  positionLabel,
  formatTime,
  onPlay,
  onPlayFailed
}: VoicePlayerProps): ReactElement {
  const palette = useTheme().vars.palette
  const audio = useRef<HTMLAudioElement | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [total, setTotal] = useState(duration)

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
      // A recording of MediaRecorder may say Infinity: the sender's wins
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

  const seek = (milliseconds: number): void => {
    const next = Math.min(Math.max(milliseconds, 0), total)
    setPosition(next)
    if (audio.current) audio.current.currentTime = next / 1000
  }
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
  const moveWithKey = (event: KeyboardEvent<HTMLElement>): void => {
    const moves: Partial<Record<string, number>> = {
      ArrowRight: position + STEP_MS,
      ArrowUp: position + STEP_MS,
      ArrowLeft: position - STEP_MS,
      ArrowDown: position - STEP_MS,
      Home: 0,
      End: total
    }
    const next = moves[event.key]
    // Alt+↑/↓ move between rooms (Settings › Shortcuts), not in the message
    if (next === undefined || hasCommandModifier(event)) return
    event.preventDefault()
    seek(next)
  }
  const seekWithPointer = (event: MouseEvent<HTMLElement>): void => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width > 0) seek(((event.clientX - box.left) / box.width) * total)
  }
  const progress = total > 0 ? position / total : 0
  // The bars never move: their place is their identity
  const placed = bars.map((height, index) => ({
    key: `bar${String(index)}`,
    height,
    start: index / bars.length
  }))

  return (
    <Box
      data-testid="voice-message"
      sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}
    >
      <Disc
        isPlaying={isPlaying}
        hasSound={src !== null}
        label={{ play: playLabel, pause: pauseLabel }}
        onClick={toggle}
      />
      <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <Box
          role="slider"
          tabIndex={0}
          aria-label={positionLabel}
          aria-valuemin={0}
          aria-valuemax={Math.round(total / 1000)}
          aria-valuenow={Math.round(position / 1000)}
          aria-valuetext={`${formatTime(position)} / ${formatTime(total)}`}
          data-testid="voice-waveform"
          onKeyDown={moveWithKey}
          onClick={seekWithPointer}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: '2px',
            height: 32,
            minWidth: 120,
            cursor: 'pointer',
            borderRadius: 1,
            '&:focus-visible': {
              outline: `2px solid ${palette.primary.main}`,
              outlineOffset: 2
            }
          }}
        >
          {placed.map(bar => (
            <Box
              key={bar.key}
              data-testid="voice-bar"
              sx={{
                width: 3,
                borderRadius: 1,
                height: `${String(Math.max(10, Math.round(bar.height * 100)))}%`,
                backgroundColor:
                  bar.start < progress
                    ? palette.primary.main
                    : palette.primary.light
              }}
            />
          ))}
        </Box>
        <Typography
          variant="caption"
          color="text.secondary"
          data-testid="voice-time"
          // Ticks while it plays: the edge of the bubble stays
          sx={tabularNums}
        >
          {formatTime(isPlaying || position > 0 ? position : total)}
        </Typography>
      </Box>
    </Box>
  )
}

/**
 * The round blue button of the bubble: play or pause.
 *
 * Used by: VoicePlayer.
 */
function Disc({
  isPlaying,
  hasSound,
  label,
  onClick
}: {
  isPlaying: boolean
  hasSound: boolean
  label: { play: string; pause: string }
  onClick?: () => void
}): ReactElement {
  const palette = useTheme().vars.palette
  const [name, icon] = isPlaying
    ? [label.pause, Pause]
    : [label.play, PlayArrow]
  return (
    <IconAction
      label={name}
      disabled={!hasSound}
      data-testid="voice-play"
      onClick={onClick}
      sx={{
        flexShrink: 0,
        borderRadius: '50%',
        backgroundColor: palette.primary.main,
        color: palette.primary.contrastText,
        '&:hover': {
          backgroundColor: palette.primary.dark,
          // A tap leaves :hover on a touch screen: keep the colour at rest
          [CANNOT_HOVER]: { backgroundColor: palette.primary.main }
        }
      }}
    >
      <Icon icon={icon} />
    </IconAction>
  )
}
