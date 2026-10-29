// Local design system: the scrolling list of messages, which tells whether
// the reader is at its bottom, keeps a reader who is there and, for one who
// went up, shows how many messages came below. Candidate for twake-ui.
import {
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef
} from 'react'

import { Badge, Box } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { LiveStatus } from '../LiveStatus/LiveStatus'
import { ExpandMore } from '../icons'
import { wallpaper } from '../wallpaper'

// A zoomed screen scrolls by fractions of a pixel; a reader a few pixels
// above the last message still reads it
const AT_BOTTOM_PX = 16

export interface TimelineProps {
  /** « Messages », with how to move: for screen readers. */
  label: string
  scroller: RefObject<HTMLDivElement | null>
  /**
   * Whether the reader is at the bottom: the list follows what grows under
   * them only then. Set it before a scroll to the bottom: the scroll event
   * comes a frame after the messages that take their height.
   */
  atBottom: RefObject<boolean>
  onScroll?: (isAtBottom: boolean) => void
  /** A press anywhere in the conversation. */
  onPress?: () => void
  /**
   * A reader who went up: a button goes down. Once messages came below, it
   * shows their count and `countLabel` joins its name.
   */
  newBelow?: {
    label: string
    count: number
    countLabel: string
    onClick: () => void
  }
  /**
   * The last message received, said by screen readers (« bob: hello »):
   * only it, not the page of older ones a scroll back loads.
   */
  announcement?: string
  /** Content in the middle, not at the bottom: a card with no messages. */
  isCentered?: boolean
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

/** Down to the last message; where that left the scroll. */
function pin(element: HTMLElement): number {
  element.scrollTop = element.scrollHeight
  return element.scrollTop
}

function moveBetweenMessages(event: KeyboardEvent<HTMLDivElement>): void {
  const step = MESSAGE_STEPS[event.key]
  const target = event.target as HTMLElement
  // Typing, menus and toolbars keep their own arrows
  if (
    !step ||
    target.closest(
      'input, textarea, [role="textbox"], [role="menu"], [role="toolbar"]'
    )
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
  atBottom,
  onScroll,
  onPress,
  newBelow,
  announcement,
  isCentered = false,
  children
}: TimelineProps): ReactElement {
  const content = useRef<HTMLDivElement>(null)
  // Where the list itself last went down to the bottom
  const pinnedTop = useRef<number | null>(null)
  const told = useRef(onScroll)
  told.current = onScroll
  // The first message and where it sits in what scrolls: messages added
  // above it (a page of history, however it was asked for) push it down
  const anchor = useRef<{ node: Element; position: number } | null>(null)
  // A message takes its height once on screen (off screen it is a box of
  // 64 px, see MessageBubble) and the list shrinks when the composer grows:
  // neither moves a reader away from the bottom
  useEffect(() => {
    const element = scroller.current
    if (!element || !content.current) return
    const place = (): void => {
      const node = content.current?.querySelector('[data-message]')
      anchor.current = node
        ? {
            node,
            position:
              node.getBoundingClientRect().top -
              element.getBoundingClientRect().top +
              element.scrollTop
          }
        : null
    }
    place()
    const observer = new ResizeObserver(() => {
      // Older messages came in above the reader: keep them where they were
      const before = anchor.current
      if (!atBottom.current && before && element.contains(before.node)) {
        const moved =
          before.node.getBoundingClientRect().top -
          element.getBoundingClientRect().top +
          element.scrollTop -
          before.position
        if (moved > 0) element.scrollTop += moved
      }
      place()
      if (atBottom.current) {
        pinnedTop.current = pin(element)
        return
      }
      // Messages deleted or a smaller window can bring the bottom to the
      // reader with no scroll event: the button goes away
      const fromBottom =
        element.scrollHeight - element.scrollTop - element.clientHeight
      if (fromBottom < AT_BOTTOM_PX) {
        atBottom.current = true
        told.current?.(true)
      }
    })
    observer.observe(element)
    observer.observe(content.current)
    return () => {
      observer.disconnect()
    }
  }, [scroller, atBottom])

  return (
    // The button stays over the list, out of what scrolls
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        position: 'relative',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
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
        onPointerDown={onPress}
        onScroll={event => {
          const element = event.currentTarget
          const fromBottom =
            element.scrollHeight - element.scrollTop - element.clientHeight
          // The event of a scroll to the bottom comes a frame late and reads
          // the height of the messages laid out since (after a resize): it
          // never moves the reader away
          const isOwnPin =
            atBottom.current && element.scrollTop === pinnedTop.current
          pinnedTop.current =
            isOwnPin && fromBottom >= AT_BOTTOM_PX ? pin(element) : null
          atBottom.current = isOwnPin || fromBottom < AT_BOTTOM_PX
          onScroll?.(atBottom.current)
        }}
        sx={theme => ({
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          py: 2,
          // No scroll bar: it took room on hover and moved the messages. The
          // wheel, keys and touch still scroll
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
          // The white bubbles of others stand out on it
          ...wallpaper(theme),
          // Inside Twake Space what scrolls keeps 16 px from the edges of the
          // frame, and the messages sit at its edge (D158). `&&`: a key of
          // its own beside the one of the wallpaper
          'html[data-embedded] &&': {
            mx: 2,
            '& [data-message], & [role="separator"]': { px: 0 }
          },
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
        {isCentered ? <Box sx={{ flex: 1 }} /> : null}
        <LiveStatus text={announcement ?? ''} />
      </Box>
      {/* A round arrow down, bottom right (workshop 2026-10-22) */}
      {newBelow ? (
        <Box
          sx={{
            position: 'absolute',
            bottom: 16,
            right: 16
          }}
        >
          <Badge
            // A zero would stay in the page, hidden
            badgeContent={newBelow.count || undefined}
            max={99}
            color="primary"
            // The name of the button says it
            slotProps={{ badge: { 'aria-hidden': true } }}
            // Apart from the pill, of the same colour
            sx={theme => ({
              '& .MuiBadge-badge': {
                border: `2px solid ${theme.vars.palette.background.paper}`
              }
            })}
          >
            <IconAction
              // Filled, as in Twake Space: unreadable over messages otherwise
              // The name starts with what the pill says (WCAG 2.5.3). Always
              // set: the icon has no text to name it
              label={
                newBelow.count > 0
                  ? `${newBelow.label}, ${newBelow.countLabel}`
                  : newBelow.label
              }
              tooltip={newBelow.label}
              data-testid="jump-to-latest"
              onClick={newBelow.onClick}
              sx={theme => ({
                bgcolor: theme.vars.palette.primary.main,
                color: theme.vars.palette.primary.contrastText,
                boxShadow: 2,
                '&:hover': { bgcolor: theme.vars.palette.primary.dark }
              })}
            >
              <ExpandMore width={24} height={24} fill="currentColor" />
            </IconAction>
          </Badge>
        </Box>
      ) : null}
    </Box>
  )
}
