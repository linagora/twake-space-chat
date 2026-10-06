// Local design system: the scrolling list of messages, which tells whether
// the reader is near its bottom (to follow new messages). Candidate for
// twake-ui.
import {
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject
} from 'react'

import { Box } from '@linagora/twake-mui'

const NEAR_BOTTOM_PX = 120

export interface TimelineProps {
  /** « Messages », with how to move: for screen readers. */
  label: string
  scroller: RefObject<HTMLDivElement | null>
  onScroll: (isNearBottom: boolean) => void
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
  children
}: TimelineProps): ReactElement {
  return (
    <Box
      ref={scroller}
      data-testid="timeline"
      role="log"
      aria-live="polite"
      // One tab stop for the whole conversation; the arrows go through it
      tabIndex={0}
      aria-label={label}
      aria-keyshortcuts="ArrowUp ArrowDown Home End"
      onKeyDown={moveBetweenMessages}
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
