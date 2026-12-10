// Local design system: a row whose `Reveal` children show on hover and on
// focus inside it, always when there is no pointer to hover with. With a
// pointer they float over the right end of the row: hidden, they take no
// room, so what ends the row (a badge) sits at the same x in every row
// (Clément, 2026-11-25). Candidate for twake-ui.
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
        position: 'relative',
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

/** What the hover or the focus reveals, over the right end of the row: one
 * per row, the controls of the row side by side in it. */
export function Reveal({ children }: { children: ReactNode }): ReactElement {
  return (
    <Box
      className="hover-reveal"
      sx={{
        display: 'flex',
        alignItems: 'center',
        position: 'absolute',
        right: 0,
        top: '50%',
        transform: 'translateY(-50%)',
        // Covers the end of the row it floats over
        bgcolor: 'background.paper',
        // No hover: always shown, so in the flow, beside what it would cover
        [CANNOT_HOVER]: {
          position: 'static',
          transform: 'none',
          bgcolor: 'transparent'
        }
      }}
    >
      {children}
    </Box>
  )
}
