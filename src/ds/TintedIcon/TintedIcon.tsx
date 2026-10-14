// Local design system: a round icon on a light tint of its colour, as the
// entries of the Create page. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function TintedIcon({
  tint,
  children
}: {
  tint: 'primary' | 'secondary' | 'success' | 'warning'
  children: ReactNode
}): ReactElement {
  return (
    <Box
      aria-hidden
      sx={theme => ({
        width: 40,
        height: 40,
        mr: 1.5,
        flexShrink: 0,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: theme.vars.palette[tint].main,
        backgroundColor: theme.alpha(theme.vars.palette[tint].main, 0.12)
      })}
    >
      {children}
    </Box>
  )
}
