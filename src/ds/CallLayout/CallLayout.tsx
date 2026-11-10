// Local design system: a conversation during a call. On a large screen the
// call takes the width and the conversation a column on its right; on a
// phone, the call above the conversation, or the call alone in a small
// frame. Without a call, nothing changes. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { CALL_CONVERSATION_WIDTH } from '../ChatShell/layout'

export function CallLayout({
  isActive,
  isAloneWhenNarrow = false,
  call,
  above,
  children
}: {
  /** A call is on: it comes first. */
  isActive: boolean
  /**
   * Below the `md` breakpoint, the call alone: what is above and the
   * conversation are hidden, still mounted (a small call window of Twake
   * Space, ADR 012).
   */
  isAloneWhenNarrow?: boolean
  call: ReactNode
  /** Over the call and the conversation: the header of the room. */
  above?: ReactNode
  /** The conversation: the timeline and the composer. */
  children: ReactNode
}): ReactElement {
  const { breakpoints } = useTheme()
  const wide = breakpoints.up('md')
  const narrow = breakpoints.down('md')
  const hiddenWhenNarrow =
    isActive && isAloneWhenNarrow ? { [narrow]: { display: 'none' } } : {}
  // The same boxes with or without a call: the conversation stays mounted
  // (its scroll, its draft) when a call starts
  return (
    <>
      <Box sx={{ display: 'contents', ...hiddenWhenNarrow }}>{above}</Box>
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
                    flex: `0 0 ${String(CALL_CONVERSATION_WIDTH)}px`,
                    // Its content never widens it: the call keeps the width
                    minWidth: 0,
                    borderLeft: 1,
                    borderColor: 'divider'
                  },
                  ...hiddenWhenNarrow
                }
              : { display: 'contents' }
          }
        >
          {children}
        </Box>
      </Box>
    </>
  )
}

/**
 * A call over the whole frame, whatever shows below: the call of another
 * room than the one shown, inside Twake Space, and the call alone in its
 * window out of the tab (Document Picture-in-Picture, D618).
 *
 * How it works: a flex box fixed to the edges of the viewport, so a filling
 * `CallStage` inside takes all of it and follows its resizing.
 *
 * Used by: EmbedCall, PipCall.
 */
export function CallCover({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: theme => theme.zIndex.appBar,
        display: 'flex',
        bgcolor: 'background.default'
      }}
    >
      {children}
    </Box>
  )
}
