// Local design system: a conversation during a call. On a large screen the
// call takes the width and the conversation a column on its right; on a
// phone, the call above the conversation. Without a call, nothing changes.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

export function CallLayout({
  isActive,
  call,
  children
}: {
  /** A call is on: it comes first. */
  isActive: boolean
  call: ReactNode
  /** The conversation: the timeline and the composer. */
  children: ReactNode
}): ReactElement {
  const wide = useTheme().breakpoints.up('md')
  // The same boxes with or without a call: the conversation stays mounted
  // (its scroll, its draft) when a call starts
  return (
    <Box
      sx={
        isActive
          ? {
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              [wide]: { flexDirection: 'row' }
            }
          : { display: 'contents' }
      }
    >
      {call}
      <Box
        data-testid={isActive ? 'call-conversation' : undefined}
        sx={
          isActive
            ? {
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                [wide]: {
                  flex: '0 0 380px',
                  // Its content never widens it: the call keeps the width
                  minWidth: 0,
                  borderLeft: 1,
                  borderColor: 'divider'
                }
              }
            : { display: 'contents' }
        }
      >
        {children}
      </Box>
    </Box>
  )
}
