import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

const STACKED_UNDER = 600

export function EqualColumns({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box sx={{ containerType: 'inline-size' }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridAutoFlow: 'column',
          gridAutoColumns: 'minmax(0, 1fr)',
          '& select': { textOverflow: 'ellipsis' },
          [`@container (max-width: ${String(STACKED_UNDER)}px)`]: {
            gridAutoFlow: 'row'
          }
        }}
      >
        {children}
      </Box>
    </Box>
  )
}
