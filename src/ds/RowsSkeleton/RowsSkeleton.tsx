// Local design system: the shimmer of a list of rows that loads (a vote box,
// then a few lines of text), as a forum list or a post draws them.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Skeleton } from '@linagora/twake-mui'

const ROWS = 5

export function RowsSkeleton({
  label,
  'data-testid': testId
}: {
  /** What a screen reader says (« Loading »). */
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
