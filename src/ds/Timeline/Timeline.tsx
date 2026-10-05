// Local design system: the scrolling list of messages, which tells whether
// the reader is near its bottom (to follow new messages). Candidate for
// twake-ui.
import { type ReactElement, type ReactNode, type RefObject } from 'react'

import { Box } from '@linagora/twake-mui'

const NEAR_BOTTOM_PX = 120

export interface TimelineProps {
  scroller: RefObject<HTMLDivElement | null>
  onScroll: (isNearBottom: boolean) => void
  children: ReactNode
}

export function Timeline({
  scroller,
  onScroll,
  children
}: TimelineProps): ReactElement {
  return (
    <Box
      ref={scroller}
      data-testid="timeline"
      role="log"
      aria-live="polite"
      onScroll={event => {
        const element = event.currentTarget
        onScroll(
          element.scrollHeight - element.scrollTop - element.clientHeight <
            NEAR_BOTTOM_PX
        )
      }}
      sx={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        py: 2,
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {/* Few messages sit at the bottom, near the composer */}
      <Box sx={{ flex: 1 }} />
      {children}
    </Box>
  )
}
