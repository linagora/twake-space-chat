// Local design system: the shimmer of a conversation that loads, drawn as its
// bubbles: the others on the left with their avatar, the user's on the right.
import { type ReactElement } from 'react'

import { Box, Skeleton } from '@linagora/twake-mui'

const AVATAR_SIZE = 32

// Who wrote each row, and how wide its bubble is
const ROWS: readonly { isOwn: boolean; width: string; height: number }[] = [
  { isOwn: false, width: '45%', height: 40 },
  { isOwn: false, width: '30%', height: 40 },
  { isOwn: true, width: '40%', height: 40 },
  { isOwn: false, width: '55%', height: 64 },
  { isOwn: true, width: '25%', height: 40 },
  { isOwn: true, width: '50%', height: 64 },
  { isOwn: false, width: '35%', height: 40 }
]

export function MessagesSkeleton({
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
      sx={{ display: 'flex', flexDirection: 'column', gap: 1, px: 2, py: 2 }}
    >
      {ROWS.map((row, index) => (
        <Box
          key={index}
          sx={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: 1,
            flexDirection: row.isOwn ? 'row-reverse' : 'row'
          }}
        >
          {row.isOwn ? null : (
            <Skeleton
              variant="circular"
              width={AVATAR_SIZE}
              height={AVATAR_SIZE}
              sx={{ flexShrink: 0 }}
            />
          )}
          <Skeleton
            variant="rounded"
            width={row.width}
            height={row.height}
            sx={{ borderRadius: '16px', maxWidth: 520 }}
          />
        </Box>
      ))}
    </Box>
  )
}
