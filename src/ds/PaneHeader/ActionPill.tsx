import { type ReactElement, type ReactNode } from 'react'

import { Box, type Theme } from '@linagora/twake-mui'

export const PILL_HEIGHT = 40

const ROUND = {
  borderTopLeftRadius: '20px',
  borderTopRightRadius: '20px',
  borderBottomLeftRadius: '20px',
  borderBottomRightRadius: '20px'
} as const

export const glassSurface = (theme: Theme) =>
  ({
    backgroundColor: theme.alpha(theme.vars.palette.background.paper, 0.4),
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    boxShadow:
      '0 0 0 1px #0000000a, 0 2px 8px #0000000a, 0 4px 40px 8px #00000005',
    ...theme.applyStyles('dark', {
      boxShadow:
        '0 0 0 1px #ffffff14, 0 2px 8px #0000000a, 0 4px 40px 8px #00000005'
    })
  }) as const

export const pillSurface = (theme: Theme) =>
  ({
    ...ROUND,
    ...glassSurface(theme)
  }) as const

export function ActionPill({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="header-actions"
      sx={theme => ({
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        gap: 0.25,
        px: 0.5,
        height: PILL_HEIGHT,
        ...pillSurface(theme)
      })}
    >
      {children}
    </Box>
  )
}
