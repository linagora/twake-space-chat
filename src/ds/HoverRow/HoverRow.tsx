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
        bgcolor: 'background.paper',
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
