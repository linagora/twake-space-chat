// Local design system: the scrolling list of messages, which tells whether
// the reader is near its bottom (to follow new messages) and keeps a reader
// who is at the bottom there. Candidate for twake-ui.
import {
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef
} from 'react'

import { Box } from '@linagora/twake-mui'

import { LiveStatus } from '../LiveStatus/LiveStatus'
import { wallpaper } from '../wallpaper'

const NEAR_BOTTOM_PX = 120
// A zoomed screen scrolls by fractions of a pixel
const AT_BOTTOM_PX = 2

export interface TimelineProps {
  /** « Messages », with how to move: for screen readers. */
  label: string
  scroller: RefObject<HTMLDivElement | null>
  onScroll?: (isNearBottom: boolean) => void
  /**
   * The last message received, said by screen readers (« bob: hello »):
   * only it, not the page of older ones a scroll back loads.
   */
  announcement?: string
  children: ReactNode
}

/** Keys that move from message to message, and where to. */
const MESSAGE_STEPS: Record<string, (index: number, count: number) => number> =
  {
    ArrowUp: (index, count) => (index < 0 ? count - 1 : Math.max(0, index - 1)),
    ArrowDown: (index, count) => Math.min(count - 1, index + 1),
    Home: () => 0,
    End: (_index, count) => count - 1
  }

function moveBetweenMessages(event: KeyboardEvent<HTMLDivElement>): void {
  const step = MESSAGE_STEPS[event.key]
  const target = event.target as HTMLElement
  // Typing, menus and toolbars keep their own arrows
  if (
    !step ||
    target.closest('input, textarea, [role="menu"], [role="toolbar"]')
  ) {
    return
  }
  const messages = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[data-message]')
  ]
  if (messages.length === 0) return
  event.preventDefault()
  const current = messages.findIndex(message => message.contains(target))
  const next = messages[step(current, messages.length)]
  next?.focus()
  next?.scrollIntoView({ block: 'nearest' })
}

export function Timeline({
  label,
  scroller,
  onScroll,
  announcement,
  children
}: TimelineProps): ReactElement {
  const content = useRef<HTMLDivElement>(null)
  const isAtBottom = useRef(true)
  // A message takes its height once on screen (off screen it is a box of
  // 64 px, see MessageBubble) and the list shrinks when the composer grows:
  // neither moves a reader away from the bottom
  useEffect(() => {
    const element = scroller.current
    if (!element || !content.current) return
    const observer = new ResizeObserver(() => {
      if (isAtBottom.current) element.scrollTop = element.scrollHeight
    })
    observer.observe(element)
    observer.observe(content.current)
    return () => {
      observer.disconnect()
    }
  }, [scroller])

  return (
    <Box
      ref={scroller}
      data-testid="timeline"
      role="log"
      // Silent: a page of older messages would be read whole; the hidden
      // status below says the new one
      aria-live="off"
      // One tab stop for the whole conversation; the arrows go through it
      tabIndex={0}
      aria-label={label}
      aria-keyshortcuts="ArrowUp ArrowDown Home End"
      onKeyDown={moveBetweenMessages}
      onScroll={event => {
        const element = event.currentTarget
        const fromBottom =
          element.scrollHeight - element.scrollTop - element.clientHeight
        isAtBottom.current = fromBottom < AT_BOTTOM_PX
        onScroll?.(fromBottom < NEAR_BOTTOM_PX)
      }}
      sx={theme => ({
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        py: 2,
        // The white bubbles of others stand out on it
        ...wallpaper(theme),
        display: 'flex',
        flexDirection: 'column'
      })}
    >
      {/* Few messages sit at the bottom, near the composer */}
      <Box sx={{ flex: 1 }} />
      {/* Never squeezed: a message off screen would shrink to nothing */}
      {/* The bottom margin on the content: a scrolling flex box may drop
          its own padding at the end, and the last bubble would touch the
          composer */}
      <Box ref={content} sx={{ flexShrink: 0, pb: 1 }}>
        {children}
      </Box>
      <LiveStatus text={announcement ?? ''} />
    </Box>
  )
}
