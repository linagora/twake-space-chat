import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { IconAction, type IconActionProps } from '@/ds/IconAction/IconAction'
import { CANNOT_HOVER } from '@/ds/hover'

const EDGE = 'min(16px, 4cqw)'
const AROUND = 360

export function CameraPreview({
  attach,
  offLabel,
  corner,
  children,
  'data-testid': testId
}: {
  attach: ((element: HTMLMediaElement) => () => void) | null
  offLabel: string | null
  corner?: ReactNode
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
        width: `min(100%, max(240px, calc((100vh - ${String(AROUND)}px) * 16 / 9)))`,
        aspectRatio: '16 / 9',
        borderRadius: 2,
        overflow: 'hidden',
        containerType: 'inline-size',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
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
          gap: EDGE,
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

export function CameraPreviewButton({
  isDanger = false,
  ...props
}: IconActionProps & { isDanger?: boolean }): ReactElement {
  return (
    <IconAction
      {...props}
      sx={theme => {
        const { common, error } = theme.vars.palette
        return {
          width: 'min(56px, 14cqw)',
          height: 'min(56px, 14cqw)',
          color: common.white,
          backgroundColor: isDanger ? error.main : 'transparent',
          border: `1px solid ${common.white}`,
          '& svg': { width: 'min(24px, 6cqw)', height: 'min(24px, 6cqw)' },
          '&:hover': {
            backgroundColor: isDanger
              ? error.dark
              : theme.alpha(common.white, 0.2),
            [CANNOT_HOVER]: {
              backgroundColor: isDanger ? error.main : 'transparent'
            }
          },
          '&:active': {
            backgroundColor: isDanger
              ? error.dark
              : theme.alpha(common.white, 0.5)
          },
          '&.Mui-disabled': {
            color: theme.alpha(common.white, 0.6),
            borderColor: theme.alpha(common.white, 0.4)
          },
          '&.Mui-focusVisible': {
            outline: `2px solid ${common.white}`,
            outlineOffset: 2,
            boxShadow: `0 0 0 2px ${common.black}`
          }
        }
      }}
    />
  )
}
