import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function TintedIcon({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      aria-hidden
      sx={theme => ({
        width: 48,
        height: 48,
        mr: 1,
        flexShrink: 0,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: theme.vars.palette.primary.main,
        backgroundColor: theme.vars.palette.primary.light,
        ...theme.applyStyles('dark', {
          color: theme.vars.palette.primary.main,
          backgroundColor: theme.alpha(theme.vars.palette.primary.main, 0.16)
        })
      })}
    >
      {children}
    </Box>
  )
}
