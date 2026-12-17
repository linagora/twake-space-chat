import { type ReactElement } from 'react'

import { Box, Skeleton } from '@linagora/twake-mui'

const ROWS = 5

export function RowsSkeleton({
  label,
  'data-testid': testId
}: {
  label: string
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      role="status"
      aria-label={label}
      data-testid={testId}
      sx={{ display: 'flex', flexDirection: 'column', gap: 2, p: 2 }}
    >
      {Array.from({ length: ROWS }, (_, index) => (
        <Box key={index} sx={{ display: 'flex', gap: 1.5 }}>
          <Skeleton
            variant="rounded"
            width={48}
            height={48}
            sx={{ flexShrink: 0 }}
          />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Skeleton variant="text" width="30%" />
            <Skeleton variant="text" width="70%" />
            <Skeleton variant="text" width="50%" />
          </Box>
        </Box>
      ))}
    </Box>
  )
}
