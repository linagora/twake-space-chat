// Local design system: what sits above a conversation and takes no room.
// Candidate for twake-ui.
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * What sits above a conversation, taking no room: it floats over the top of
 * the list that scrolls under it, and tells its height.
 *
 * How it works: a box of height 0 in the column holds the content, placed
 * with `position: absolute`; a `ResizeObserver` reports the height of the
 * content (the header and the bars under it) to `onHeight`, which the list
 * uses for its top padding and the start of its top fade. No blur layer: the
 * list is transparent down to the header foot, then opaque 48 px below (D930,
 * Swann's mockup 2026-12-11). Used by: ChatPaneTop.
 */
export function FloatingTop({
  onHeight,
  children
}: {
  onHeight: (height: number) => void
  children: ReactNode
}): ReactElement {
  const content = useRef<HTMLDivElement>(null)
  const told = useRef(onHeight)
  told.current = onHeight
  useEffect(() => {
    const element = content.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      // Put away (display none): its height is no news
      if (element.offsetHeight > 0) told.current(element.offsetHeight)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [])
  return (
    <Box sx={{ height: 0, position: 'relative', zIndex: 1 }}>
      <Box
        ref={content}
        data-testid="floating-top"
        sx={{ position: 'absolute', top: 0, left: 0, right: 0 }}
      >
        {children}
      </Box>
    </Box>
  )
}

/**
 * The bars under a floating header, on an opaque paper so the messages
 * scrolling under do not show through them.
 *
 * How it works: `:empty` hides the band when none of its bars renders (React
 * leaves no node for a component that returns null). Used by: ChatPaneTop.
 */
export function FloatingBars({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="floating-bars"
      sx={{ bgcolor: 'background.paper', '&:empty': { display: 'none' } }}
    >
      {children}
    </Box>
  )
}
