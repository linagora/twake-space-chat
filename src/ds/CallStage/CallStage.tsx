// Local design system: a call in a conversation: the grid of the people and
// shared screens, and the controls under it. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { alpha, Box, Typography, useTheme } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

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
  /** A mark on the tile (a raised hand); its meaning is in `statusLabel`. */
  mark?: ReactNode
}

export interface CallStageControl {
  label: string
  icon: ReactNode
  /** On/off controls (microphone, camera, screen); absent for an action. */
  isPressed?: boolean
  /** Red: hang up, or a microphone or a camera that is off. */
  isDanger?: boolean
  /** Waiting for the browser or the call server: not clickable again. */
  isBusy?: boolean
  onClick: () => void
  'data-testid'?: string
}

export function CallStage({
  label,
  controlsLabel,
  tiles,
  controls,
  banner,
  isEncrypted,
  fills = false
}: {
  /** Names the region: « Call ». */
  label: string
  /** The name of the bar of buttons, another than the one of the call. */
  controlsLabel: string
  tiles: readonly CallStageTile[]
  controls: readonly CallStageControl[]
  /** Above the grid: what the call server says (recording), the captions. */
  banner?: ReactNode
  /** The media is encrypted end to end: said to the tests, shown later. */
  isEncrypted?: boolean
  /**
   * Takes all the height it is given, the videos as large as they fit
   * (a call beside the conversation); otherwise above it, its height capped.
   * `always`: at every width, the call alone in a small frame.
   */
  fills?: boolean | 'always'
}): ReactElement {
  const theme = useTheme()
  const fillsFrom = theme.breakpoints.up(fills === 'always' ? 'xs' : 'md')
  const filling = <Style extends object>(
    style: Style
  ): Record<string, Style> => (fills ? { [fillsFrom]: style } : {})
  return (
    <Box
      component="section"
      aria-label={label}
      data-testid="call-stage"
      data-encrypted={
        isEncrypted === undefined ? undefined : String(isEncrypted)
      }
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        p: 1.5,
        backgroundColor: theme.palette.grey[900],
        color: theme.palette.common.white,
        ...filling({ flex: 1, minHeight: 0, minWidth: 0 })
      }}
    >
      {banner}
      {/* One row, whatever the number of people: it scrolls sideways
          rather than growing into a grid of small tiles. Reached by the
          keyboard, to scroll it (WCAG 2.1.1) */}
      <Box
        component="ul"
        tabIndex={0}
        aria-label={label}
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          display: 'flex',
          gap: 1,
          overflowX: 'auto',
          overflowY: 'hidden',
          '& > li': { flex: '1 0 160px', maxWidth: 480 },
          '&:focus-visible': { outline: 2, outlineOffset: 2 },
          ...filling({
            flex: 1,
            minHeight: 0,
            alignItems: 'center',
            // As large as the height lets it: the video is cropped, never the row
            '& > li': {
              flex: '1 0 280px',
              maxWidth: 'none',
              maxHeight: '100%'
            }
          })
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
            {tile.mark ? (
              <Box
                aria-hidden
                sx={{
                  position: 'absolute',
                  top: 6,
                  right: 8,
                  display: 'flex',
                  p: 0.5,
                  borderRadius: 1,
                  color: theme.palette.common.black,
                  backgroundColor: theme.palette.warning.light
                }}
              >
                {tile.mark}
              </Box>
            ) : null}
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
        aria-label={controlsLabel}
        // Wraps in a small frame rather than pushing its last buttons out
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 1.5
        }}
      >
        {controls.map(control => (
          <IconAction
            // Not the label: it changes with the state, and a new button
            // would lose the focus of the keyboard
            key={control['data-testid'] ?? control.label}
            label={control.label}
            aria-pressed={control.isPressed}
            aria-busy={control.isBusy}
            // Not `disabled`: the button just pressed would lose the focus
            // of the keyboard (WCAG 2.4.3); a press while busy does nothing
            aria-disabled={control.isBusy}
            data-testid={control['data-testid']}
            onClick={() => {
              if (!control.isBusy) control.onClick()
            }}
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
              },
              '&.Mui-disabled': {
                color: alpha(theme.palette.common.white, 0.6)
              }
            }}
          >
            {control.icon}
          </IconAction>
        ))}
      </Box>
    </Box>
  )
}
