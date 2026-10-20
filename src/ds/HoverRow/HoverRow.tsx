// Local design system: a row whose `Reveal` children show on hover and on
// focus inside it, always when there is no pointer to hover with.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function HoverRow({ children }: { children: ReactNode }): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        flex: 1,
        minWidth: 0,
        '& .hover-reveal': { opacity: 0 },
        '&:hover .hover-reveal, &:focus-within .hover-reveal': { opacity: 1 },
        '@media (hover: none)': { '& .hover-reveal': { opacity: 1 } }
      }}
    >
      {children}
    </Box>
  )
}

export function Reveal({ children }: { children: ReactNode }): ReactElement {
  return <Box className="hover-reveal">{children}</Box>
}
