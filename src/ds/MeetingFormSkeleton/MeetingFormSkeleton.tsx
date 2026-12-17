import { type ReactElement } from 'react'

import { Box, Skeleton } from '@linagora/twake-mui'

const ROWS = [
  { bar: 150 },
  { bar: 110 },
  { bar: 130, hasGap: true },
  { bar: 90 },
  { bar: 170 }
]

const DATE_LINES = [
  {
    id: 'date',
    shapes: [
      { w: 200, h: 14 },
      { w: 90, h: 14 }
    ]
  },
  {
    id: 'zone',
    shapes: [
      { w: 134, h: 12 },
      { w: 92, h: 12 }
    ]
  }
]

export function MeetingFormSkeleton({
  isMobile = false,
  'data-testid': testId
}: {
  isMobile?: boolean
  'data-testid'?: string
}): ReactElement {
  const px = isMobile ? 2 : 4
  return (
    <Box
      aria-hidden="true"
      data-testid={testId}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
        overflow: 'hidden',
        bgcolor: 'background.paper'
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexShrink: 0,
          height: 58,
          px
        }}
      >
        <Skeleton variant="rounded" width={96} height={24} />
        {!isMobile && (
          <Skeleton
            variant="rounded"
            width={20}
            height={20}
            sx={{ ml: 'auto', mr: '50px' }}
          />
        )}
      </Box>
      <Box sx={{ flex: 1, minHeight: 0, overflow: 'hidden', px, pt: 0.75 }}>
        <Skeleton variant="rounded" width="100%" height={48} />
        <Box sx={{ display: 'flex', gap: 1.5, height: 77, mt: 2 }}>
          <Skeleton
            variant="rounded"
            width={24}
            height={24}
            sx={{ mt: '23px' }}
          />
          <Box sx={{ mt: 1.5 }}>
            {DATE_LINES.map(({ id, shapes }) => (
              <Box key={id} sx={{ display: 'flex', gap: 2, mb: '9px' }}>
                {shapes.map(({ w, h }) => (
                  <Skeleton key={w} variant="rounded" width={w} height={h} />
                ))}
              </Box>
            ))}
          </Box>
        </Box>
        <Skeleton variant="rounded" width="100%" height={39} />
        {ROWS.map(({ bar, hasGap }) => (
          <Box
            key={bar}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              height: 40,
              mt: 2,
              mb: hasGap ? 3 : 0
            }}
          >
            <Skeleton variant="rounded" width={24} height={24} />
            <Skeleton variant="rounded" width={bar} height={14} />
          </Box>
        ))}
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          px,
          py: 2
        }}
      >
        <Skeleton variant="rounded" width={110} height={14} />
        <Skeleton
          variant="rounded"
          width={81}
          height={40}
          sx={{ borderRadius: 20 }}
        />
      </Box>
    </Box>
  )
}
