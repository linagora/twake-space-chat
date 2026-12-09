// Local design system: the shimmer of the info of a room that loads (avatar,
// name, one line). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Skeleton } from '@linagora/twake-mui'

import { HERO_AVATAR_SIZE } from '@/ds/heroAvatar'

export function InfoSkeleton({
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
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1.5,
        p: 3
      }}
    >
      <Skeleton
        variant="circular"
        width={HERO_AVATAR_SIZE}
        height={HERO_AVATAR_SIZE}
      />
      <Skeleton variant="text" width="50%" height={28} />
      <Skeleton variant="text" width="30%" />
    </Box>
  )
}
