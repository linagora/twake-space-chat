// Local design system: a row whose `Reveal` children show on hover and on
// focus inside it, always when there is no pointer to hover with.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase } from '@linagora/twake-mui'

import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'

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
        '&:focus-within .hover-reveal': { opacity: 1 },
        [CAN_HOVER]: { '&:hover .hover-reveal': { opacity: 1 } },
        [CANNOT_HOVER]: { '& .hover-reveal': { opacity: 1 } }
      }}
    >
      {children}
    </Box>
  )
}

/** The main part of the row, pressed as one: picture and name of a person. */
export function RowButton({
  children,
  onClick,
  'data-testid': testId
}: {
  children: ReactNode
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    // A div: what it holds (an avatar, a name) has no place in a <button>
    <ButtonBase
      component="div"
      data-testid={testId}
      onClick={onClick}
      sx={{
        flex: 1,
        minWidth: 0,
        gap: 2,
        justifyContent: 'flex-start',
        textAlign: 'start'
      }}
    >
      {children}
    </ButtonBase>
  )
}

export function Reveal({ children }: { children: ReactNode }): ReactElement {
  return <Box className="hover-reveal">{children}</Box>
}
