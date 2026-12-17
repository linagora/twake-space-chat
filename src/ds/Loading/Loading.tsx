import { type ReactElement } from 'react'

import { Box, CircularProgress } from '@linagora/twake-mui'

export function Loading({
  label,
  padding = 3
}: {
  label: string
  padding?: number
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        justifyContent: 'center',
        p: padding,
        overflow: 'hidden'
      }}
    >
      <CircularProgress aria-label={label} />
    </Box>
  )
}
