// Local design system: a call in a conversation: the grid of the people and
// shared screens, and the controls under it. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import {
  alpha,
  Box,
  IconButton,
  Typography,
  useTheme
} from '@linagora/twake-mui'

export interface CallStageTile {
  id: string
  /** « Pierre », « Pierre (screen) ». */
  name: string
  /** The video, or null to show the avatar. */
  video: ReactNode
  avatar: ReactNode
  isSpeaking: boolean
  /** « Microphone off », read with the name. */
  statusLabel: string | null
}

export interface CallStageControl {
  label: string
  icon: ReactNode
  /** On/off controls (microphone, camera, screen); absent for an action. */
  isPressed?: boolean
  /** The red one: hang up. */
  isDanger?: boolean
  onClick: () => void
  'data-testid'?: string
}

export function CallStage({
  label,
  tiles,
  controls
}: {
  /** Names the region: « Call ». */
  label: string
  tiles: readonly CallStageTile[]
  controls: readonly CallStageControl[]
}): ReactElement {
  const theme = useTheme()
  return (
    <Box
      component="section"
      aria-label={label}
      data-testid="call-stage"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        p: 1.5,
        backgroundColor: theme.palette.grey[900],
        color: theme.palette.common.white
      }}
    >
      <Box
        component="ul"
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          display: 'grid',
          gap: 1,
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          maxHeight: '40vh',
          overflowY: 'auto'
        }}
      >
        {tiles.map(tile => (
          <Box
            component="li"
            key={tile.id}
            data-testid="call-tile"
            sx={{
              position: 'relative',
              aspectRatio: '16 / 9',
              borderRadius: 2,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: alpha(theme.palette.common.white, 0.08),
              outline: tile.isSpeaking
                ? `3px solid ${theme.palette.success.light}`
                : 'none',
              '& video': { width: '100%', height: '100%', objectFit: 'cover' }
            }}
          >
            {tile.video ?? tile.avatar}
            <Typography
              variant="caption"
              sx={{
                position: 'absolute',
                left: 8,
                bottom: 6,
                px: 0.75,
                borderRadius: 1,
                color: theme.palette.common.white,
                backgroundColor: alpha(theme.palette.common.black, 0.6)
              }}
            >
              {tile.name}
              {tile.statusLabel ? ` · ${tile.statusLabel}` : ''}
            </Typography>
          </Box>
        ))}
      </Box>
      <Box
        role="toolbar"
        aria-label={label}
        sx={{ display: 'flex', justifyContent: 'center', gap: 1.5 }}
      >
        {controls.map(control => (
          <IconButton
            key={control.label}
            aria-label={control.label}
            title={control.label}
            aria-pressed={control.isPressed}
            data-testid={control['data-testid']}
            onClick={control.onClick}
            sx={{
              width: 48,
              height: 48,
              color: theme.palette.common.white,
              backgroundColor: control.isDanger
                ? theme.palette.error.main
                : control.isPressed === false
                  ? alpha(theme.palette.common.white, 0.08)
                  : alpha(theme.palette.common.white, 0.24),
              '&:hover': {
                backgroundColor: control.isDanger
                  ? theme.palette.error.dark
                  : alpha(theme.palette.common.white, 0.32)
              }
            }}
          >
            {control.icon}
          </IconButton>
        ))}
      </Box>
    </Box>
  )
}
