// Local design system: a page that takes the place of the conversation (the
// info of a room, as in the Flutter Twake Chat): its header stays, its body
// scrolls. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { arriving, EASE_DRAWER } from '../motion'

export function DetailPage({
  header,
  children,
  isInScroller = false,
  'data-testid': testId
}: {
  header: ReactNode
  children: ReactNode
  /**
   * In a pane that scrolls itself (the side pane): the page grows with its
   * content and its header stays at the top, one scroll bar for both.
   */
  isInScroller?: boolean
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{
        ...(isInScroller ? {} : { flex: 1, minHeight: 0 }),
        display: 'flex',
        flexDirection: 'column',
        // Arrives from the side it opens from (D34)
        ...arriving('translateX(16px)', 200, EASE_DRAWER)
      }}
    >
      {isInScroller ? (
        <Box
          sx={{
            position: 'sticky',
            top: 0,
            zIndex: 1,
            backgroundColor: 'background.paper'
          }}
        >
          {header}
        </Box>
      ) : (
        header
      )}
      <Box
        // `relative`: what is hidden for screen readers only (absolute) stays
        // in the scroller, or the page under it could scroll too
        sx={
          isInScroller
            ? {}
            : { flex: 1, minHeight: 0, overflowY: 'auto', position: 'relative' }
        }
      >
        {children}
      </Box>
    </Box>
  )
}

/**
 * The head of a detail page: on the grey of the frame, white cards on it.
 * Inside Twake Space, on the paper of the page (D158): the cards are outlined.
 */
export function DetailHero({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="detail-hero"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        pt: 3,
        pb: 2,
        backgroundColor: 'background.default',
        'html[data-embedded] &': { backgroundColor: 'background.paper' }
      }}
    >
      {children}
    </Box>
  )
}

/**
 * A pane kept mounted while a detail page covers it: what it holds (a call,
 * a scroll position, a draft) waits for the way back.
 */
export function KeptPane({
  isHidden,
  children
}: {
  isHidden: boolean
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: isHidden ? 'none' : 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0
      }}
    >
      {children}
    </Box>
  )
}
