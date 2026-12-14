// Local design system: the form of Twake Calendar for a new event while it
// loads, in grey shapes only. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Skeleton } from '@linagora/twake-mui'

/** Icon and text bar of each row under the participants (widths in px). */
const ROWS = [
  { bar: 150 },
  { bar: 110 },
  { bar: 130, hasGap: true },
  { bar: 90 },
  { bar: 170 }
]

/** The two lines of the date row: the width and height of each shape. */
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

/**
 * The form of Twake Calendar that creates an event, as grey shapes: header,
 * title, date, participants, rows of the other fields and the actions. No
 * text, icon or control, so that nothing reads as a real form before
 * Calendar's page takes over.
 *
 * How it works: fills its box (hidden from assistive technologies, the host
 * says the form is loading) and keeps the geometry of the real form (header
 * 58 px, fields 48 / 39 px, rows 40 px, actions at the bottom) so nothing
 * jumps when Calendar replaces it. The top-right corner of the header is left
 * free for the close button of the dialog; the shape of the expand button sits
 * beside it on a desktop screen only. The shimmer stops under
 * `prefers-reduced-motion` by the global rule of the theme.
 *
 * Used by: MeetingDialog (« Schedule a meeting »).
 */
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
        {/* Left of the close button (34 px, 8 px of air) of the dialog */}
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
