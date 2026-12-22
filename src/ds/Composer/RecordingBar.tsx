import { useRef, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import {
  Box,
  Button,
  keyframes,
  Tooltip,
  Typography
} from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { Mic } from '@/ds/icons'
import { prefersReducedMotion } from '@/ds/motion'
import { tabularNums } from '@/ds/text'

import { RoundButton } from './RoundButton'
import { useRecordingFrames } from './useRecordingFrames'
import { wallpaper } from '../wallpaper'

const blink = keyframes`50% { opacity: 0.35; }`

const halo = (opacity: number): object => ({
  position: 'absolute',
  inset: 0,
  borderRadius: '50%',
  backgroundColor: 'primary.main',
  opacity,
  willChange: 'transform'
})

const forScreenReadersOnly = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap'
} as const

export function RecordingBar({
  time,
  recordingLabel,
  cancelLabel,
  cancelTooltip = '',
  sendLabel,
  sendTooltip,
  readLevel,
  onCancel,
  onSend
}: {
  time: string
  recordingLabel: string
  cancelLabel: string
  cancelTooltip?: string
  sendLabel: string
  sendTooltip: string
  readLevel: () => number
  onCancel: () => void
  onSend: () => void
}): ReactElement {
  const isDense = useDense()
  const isReduced = prefersReducedMotion()
  const refs = {
    canvas: useRef<HTMLCanvasElement>(null),
    wide: useRef<HTMLElement>(null),
    narrow: useRef<HTMLElement>(null)
  }
  useRecordingFrames(refs, readLevel, isReduced)
  return (
    <Box
      sx={theme => ({
        p: isDense ? 1 : 2,
        pt: 1,
        // The halos swell past the bar: clipped a little beyond it, they
        // cannot widen a scroll area around it.
        overflow: 'clip',
        overflowClipMargin: '32px',
        ...wallpaper(theme)
      })}
      data-testid="voice-recorder"
    >
      <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1 }}>
        <Box
          sx={{
            flex: 1,
            minWidth: 0,
            // Keeps the wide halo (23 px past the button) off « Cancel ».
            mr: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            p: isDense ? 0 : '4px',
            pl: 1.5,
            minHeight: isDense ? 40 : 48,
            border: 1,
            borderColor: 'divider',
            borderRadius: '22px',
            backgroundColor: 'background.paper'
          }}
        >
          <Box
            aria-hidden="true"
            sx={{
              flex: 'none',
              width: 10,
              height: 10,
              borderRadius: '50%',
              backgroundColor: 'error.main',
              animation: isReduced
                ? 'none'
                : `${blink} 1.6s ease-in-out infinite`
            }}
          />
          <Typography
            aria-hidden="true"
            data-testid="voice-elapsed"
            sx={{ flex: 'none', ...tabularNums }}
          >
            {time}
          </Typography>
          <Box component="span" sx={forScreenReadersOnly}>
            {recordingLabel}
          </Box>
          <Box
            component="canvas"
            ref={refs.canvas}
            aria-hidden="true"
            data-testid="voice-waveform"
            sx={{
              flex: 1,
              minWidth: 0,
              width: 0,
              height: 32,
              color: 'primary.main'
            }}
          />
          <Tooltip title={cancelTooltip} describeChild>
            <Button
              data-testid="voice-cancel"
              onClick={onCancel}
              sx={{
                flex: 'none',
                minHeight: 32,
                px: 1,
                color: 'primary.main',
                fontWeight: 600,
                whiteSpace: 'nowrap'
              }}
            >
              {cancelLabel}
            </Button>
          </Tooltip>
        </Box>
        <Box sx={{ position: 'relative', isolation: 'isolate', flex: 'none' }}>
          <Box
            aria-hidden="true"
            data-testid="voice-halo"
            sx={{
              position: 'absolute',
              inset: 0,
              zIndex: -1,
              pointerEvents: 'none'
            }}
          >
            <Box ref={refs.wide} sx={halo(0.16)} />
            <Box ref={refs.narrow} sx={halo(0.28)} />
          </Box>
          <RoundButton
            label={sendLabel}
            tooltip={sendTooltip}
            data-testid="voice-send"
            onClick={onSend}
          >
            <Icon icon={Mic} size={24} />
          </RoundButton>
        </Box>
      </Box>
    </Box>
  )
}
