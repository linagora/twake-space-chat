// Local design system: a page that takes the place of the conversation (the
// info of a room, as in the Flutter Twake Chat): its header stays, its body
// scrolls. Candidate for twake-ui.
import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box } from '@linagora/twake-mui'

import { FloatingWindowsGap } from '../FloatingWindow/FloatingWindowsGap'
import { scrollerOf } from '../scrollerOf'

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
        // In a scroller, at least its height: the paper at the end fills
        // what a short list leaves (D261); less the bottom padding of the pane
        ...(isInScroller
          ? { flex: '1 0 auto', minHeight: 'calc(100% - 16px)' }
          : { flex: 1, minHeight: 0 }),
        display: 'flex',
        // No entrance of its own: the pane that opens carries it, and a page
        // that replaces another is just there (D633)
        flexDirection: 'column'
      }}
    >
      {isInScroller ? (
        <Box
          sx={{
            position: 'sticky',
            top: 0,
            // Over what scrolls under it: the labels of the text fields and
            // the badges are at 1 too and come later in the page
            zIndex: 2,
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
            ? { flex: 1, display: 'flex', flexDirection: 'column' }
            : { flex: 1, minHeight: 0, overflowY: 'auto', position: 'relative' }
        }
      >
        {children}
        {/* In a scroller, the room under the windows is the pane's */}
        {isInScroller ? null : <FloatingWindowsGap />}
      </Box>
    </Box>
  )
}

/**
 * A page of a scrolling pane that another page covers for a moment: it stays
 * mounted, with its tab and its dialogs, and finds its place in the scroll
 * again when it shows. `contents`: its page stays a child of the pane.
 */
export function KeptPage({
  isHidden,
  children
}: {
  isHidden: boolean
  children: ReactNode
}): ReactElement {
  const root = useRef<HTMLElement>(null)
  const place = useRef(0)
  useLayoutEffect(() => {
    const scroller = scrollerOf(root.current)
    if (!scroller) return
    if (isHidden) {
      scroller.scrollTop = 0
      return
    }
    scroller.scrollTop = place.current
    const remember = (): void => {
      place.current = scroller.scrollTop
    }
    scroller.addEventListener('scroll', remember, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', remember)
    }
  }, [isHidden])
  return (
    <Box ref={root} sx={{ display: isHidden ? 'none' : 'contents' }}>
      {children}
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

/** What sits on the paper under the grey head of a detail page. */
export function DetailSurface({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    // Down to the end of the page: no grey under a short list
    <Box
      data-testid={testId}
      sx={{
        flexGrow: 1,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'background.paper',
        // The tab panel grows too: an empty tab still fills the pane
        '& > [role="tabpanel"]': { flex: 1 }
      }}
    >
      {children}
    </Box>
  )
}
