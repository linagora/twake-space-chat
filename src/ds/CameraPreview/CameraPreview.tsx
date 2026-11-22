// Local design system: the camera of the user before a call, as the tile of
// the pre-join of Meet: a 16:9 mirror with its controls drawn over it.
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { IconAction, type IconActionProps } from '@/ds/IconAction/IconAction'

/** The space between the controls and the edge of the tile, in px. */
const EDGE = 12
/**
 * What a dialog shows around the tile (title, device pickers, actions), in
 * px: the tile gives it up from the height of the window, so that the dialog
 * does not scroll on a low screen.
 * ponytail: an estimate for the twake-mui dialog of the pre-call screen, not
 * measured in a browser; tune it there, or make it a prop for a second user.
 */
const AROUND = 360

/**
 * A 16:9 rounded tile that plays the camera, mirrored as in every call app.
 * `attach` plays the camera in the video element it is given and returns what
 * stops it (the media of the calls owns the camera, the tile never opens it);
 * an Effect calls it once the video is on the page and runs its return when
 * the camera changes or the tile goes. Without `attach` the tile stays, dark,
 * and says `offLabel` (camera off, refused), or nothing when it is null (the
 * camera is opening: it is not off). Only the video is
 * mirrored: `children` (bottom centre) and `corner` (bottom right) are drawn
 * over it, outside the mirrored element, so their icons read the right way.
 * Used by: PreCallDialog.
 */
export function CameraPreview({
  attach,
  offLabel,
  corner,
  children,
  'data-testid': testId
}: {
  attach: ((element: HTMLMediaElement) => () => void) | null
  /** « Camera off », shown in the dark tile; null while the camera opens. */
  offLabel: string | null
  /** A control over the bottom right of the tile. */
  corner?: ReactNode
  /** The controls over the bottom centre of the tile. */
  children?: ReactNode
  'data-testid'?: string
}): ReactElement {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(
    () => (attach && ref.current ? attach(ref.current) : undefined),
    [attach]
  )
  return (
    <Box
      data-testid={testId}
      sx={theme => ({
        position: 'relative',
        alignSelf: 'center',
        // As wide as its place, less on a low window; never under 240 px
        width: `min(100%, max(240px, calc((100vh - ${String(AROUND)}px) * 16 / 9)))`,
        aspectRatio: '16 / 9',
        borderRadius: 2,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        // Dark in both schemes, as the tiles of a call
        backgroundColor: theme.vars.palette.grey[900],
        color: theme.vars.palette.common.white
      })}
    >
      {attach ? (
        <Box
          component="video"
          ref={ref}
          autoPlay
          muted
          playsInline
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: 'scaleX(-1)'
          }}
        />
      ) : (
        offLabel && <Typography variant="body2">{offLabel}</Typography>
      )}
      <Box
        sx={{
          position: 'absolute',
          bottom: EDGE,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          gap: 1,
          // The band is as wide as the tile: only its buttons take the pointer
          pointerEvents: 'none',
          '& > *': { pointerEvents: 'auto' }
        }}
      >
        {children}
      </Box>
      {corner ? (
        <Box sx={{ position: 'absolute', bottom: EDGE, right: EDGE }}>
          {corner}
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * A round button drawn over the camera: a white icon on a dark backing that
 * stays legible over any picture, red when `isDanger` (a microphone or a
 * camera that is off), 40 px wide (targets of 24 px at least, WCAG 2.2).
 * A light border draws its edge on the dark tile, where the dark backing
 * alone would vanish. A disabled one keeps its backing and a fainter border:
 * the disabled style of the theme would vanish on the tile.
 * Keyboard focus: the theme gives an icon button no ring (only the ripple of
 * MUI, hardly seen on the dark backing), so it gets a white one, with a black
 * one under it so that it shows over a bright picture too.
 * Used by: PreCallToggles, PreCallBackground.
 */
export function CameraPreviewButton({
  isDanger = false,
  ...props
}: IconActionProps & { isDanger?: boolean }): ReactElement {
  return (
    <IconAction
      {...props}
      sx={theme => {
        const { common, error } = theme.vars.palette
        const backing = isDanger ? error.main : theme.alpha(common.black, 0.6)
        return {
          width: 40,
          height: 40,
          color: common.white,
          backgroundColor: backing,
          border: `1px solid ${theme.alpha(common.white, 0.5)}`,
          '&:hover': {
            backgroundColor: isDanger
              ? error.dark
              : theme.alpha(common.black, 0.8)
          },
          '&.Mui-disabled': {
            color: theme.alpha(common.white, 0.6),
            backgroundColor: theme.alpha(common.black, 0.6),
            borderColor: theme.alpha(common.white, 0.3)
          },
          '&.Mui-focusVisible': {
            outline: `2px solid ${common.white}`,
            outlineOffset: 2,
            // Fills the offset: white on black shows over any picture
            boxShadow: `0 0 0 2px ${common.black}`
          }
        }
      }}
    />
  )
}
