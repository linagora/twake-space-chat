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

import { Box } from '@linagora/twake-mui'

import { hasCommandModifier } from '@/ds/commandModifier'

import {
  FLOATING_WINDOWS_GAP,
  FloatingWindowsGap
} from '../FloatingWindow/FloatingWindowsGap'
import { LiveStatus } from '../LiveStatus/LiveStatus'
import { barShownOnScroll, showBarOnScroll } from '../scrollbarOnScroll'
import { wallpaper } from '../wallpaper'
import { type FloatingAction, FloatingButtons } from './FloatingButtons'

// A zoomed screen scrolls by fractions of a pixel; a reader a few pixels
// above the last message still reads it
const AT_BOTTOM_PX = 16

// Messages fade out over this height above the composer, instead of being cut
// by a hard edge that reads as a line
const EDGE_FADE_PX = 16

// How far a message starts below a floating header, under its own height
const BELOW_HEADER_PX = 16

// Under a floating header a message fades progressively behind it, relative
// to the header foot: transparent down to 40 px above the foot, then rgba .05
// at -24, .15 at -8 and opaque 8 px below it (Swann, 2026-12-13, D930)
const topFadeStops = (inset: number): string =>
  [
    'transparent 0',
    `transparent ${String(inset - 40)}px`,
    `rgba(0,0,0,.05) ${String(inset - 24)}px`,
    `rgba(0,0,0,.15) ${String(inset - 8)}px`,
    `#000 ${String(inset + 8)}px`
  ].join(', ')

/**
 * The mask of the list: fading in progressively under the header, opaque just
 * below its foot, and, given `bottomFadePx`, transparent again at the bottom edge,
 * starting that many px above it. Without a header, only the bottom fade.
 */
function fadeMask(
  topInset: number | undefined,
  bottomFadePx: number | undefined
): string | undefined {
  const topStops = topInset === undefined ? '' : topFadeStops(topInset)
  const bottom =
    bottomFadePx === undefined
      ? ''
      : `#000 calc(100% - ${String(bottomFadePx)}px), transparent`
  const stops = [topStops, bottom].filter(Boolean).join(', ')
  return stops === '' ? undefined : `linear-gradient(to bottom, ${stops})`
}

// With a floating composer the conversation passes behind it: the fade is the
// last 40 px of the page, whatever the composer's height (Swann's mockup)
const PAGE_FADE_PX = 40

// While the composer floats over the bottom of the timeline: its height
// is set by the pane in this variable (`FloatingComposer`), 0 elsewhere
export const COMPOSER_HEIGHT_VAR = '--composer-height'
/** Set on the parent by `FloatingComposer` while the composer floats. */
export const COMPOSER_FLOATS_ATTR = 'data-composer-floats'
const FLOATS = `[${COMPOSER_FLOATS_ATTR}]`
const COMPOSER_HEIGHT = `var(${COMPOSER_HEIGHT_VAR}, 0px)`

/** Marks the list `data-faded` while it is not at its very bottom (no render). */
function markFaded(element: HTMLElement): void {
  const below = element.scrollHeight - element.scrollTop - element.clientHeight
  element.toggleAttribute('data-faded', below > 1)
}

export interface TimelineProps {
  /** « Messages », with how to move: for screen readers. */
  label: string
  scroller: RefObject<HTMLDivElement | null>
  /**
   * Whether the reader is at the bottom: the list follows what grows under
   * them only then. The owner moves the list to the bottom with
   * `moveToBottom`, never by its `scrollTop`: the scroll event comes a frame
   * after the messages that take their height, and the list must know the
   * move was not the reader's.
   */
  atBottom: RefObject<boolean>
  onScroll?: (isAtBottom: boolean) => void
  /**
   * The list or its content changed size and the reader is not at the
   * bottom: put the reader's place back (an image loaded above it).
   */
  onResize?: () => void
  /** Put away, with its place kept by the caller (a thread shows instead). */
  isHidden?: boolean
  /** A press anywhere in the conversation. */
  onPress?: () => void
  /**
   * A reader who went up: a button goes down. Once messages came below, it
   * shows their count and `countLabel` joins its name.
   */
  newBelow?: FloatingAction
  /**
   * Unread messages that name the reader: a button above the one that goes
   * down, at the bottom too. Once it goes, the keyboard it held is back on
   * the list.
   */
  mentionJump?: FloatingAction
  /**
   * The last message received, said by screen readers (« bob: hello »):
   * only it, not the page of older ones a scroll back loads.
   */
  announcement?: string
  /** Content in the middle, not at the bottom: a card with no messages. */
  isCentered?: boolean
  /**
   * The height in px of a header that floats over the top of the list: the
   * list starts below it; the header draws a background behind its content
   * alone, the messages show everywhere else (a room).
   */
  topInset?: number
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

/**
 * Where the list last was, and whether the scroll event of a move to the
 * bottom (its own or its owner's) is still to come.
 */
interface Place {
  top: number
  isPinPending: boolean
}

// ponytail: module-level, keyed by the scrolling element, so that
// moveToBottom, called by the owner with the element alone, notes its move
// where that element's Timeline reads it; the entry goes with the element
const places = new WeakMap<HTMLElement, Place>()

function placeOf(element: HTMLElement): Place {
  let place = places.get(element)
  if (!place) {
    place = { top: 0, isPinPending: false }
    places.set(element, place)
  }
  return place
}

/** Down to the last message, noted as the place the next scroll event lands. */
function pin(element: HTMLElement): void {
  const place = placeOf(element)
  const before = element.scrollTop
  element.scrollTop = element.scrollHeight
  place.top = element.scrollTop
  // A scroll event follows a move only: a pin already at the bottom has
  // none, and keeps waiting for the event of an earlier move of the frame
  place.isPinPending ||= place.top !== before
}

/**
 * Down to the last message, for the owner of the list (a room opening, a
 * message arriving, the reader's own reply): unlike a bare `scrollTop`, the
 * Timeline knows the move is not the reader's.
 *
 * How it works: sets `atBottom` first, then moves like the Timeline's own
 * pin and notes where it left the list, so the scroll event a frame later
 * keeps the reader at the bottom even when the messages grew meanwhile.
 *
 * Used by: useTimelinePlace (toBottom), ThreadConversation.
 */
export function moveToBottom(
  element: HTMLElement,
  atBottom: RefObject<boolean>
): void {
  atBottom.current = true
  pin(element)
}

/**
 * Whether the reader is at the bottom after a scroll event; keeps them there
 * when the event is the late echo of a move to the bottom.
 *
 * How it works: the event of a move to the bottom comes a frame late and
 * reads the height of the messages laid out since (a « New messages »
 * separator, a message at its own height). While `atBottom` holds, the
 * echo of a pin (the list's own or the owner's `moveToBottom`) lands where
 * the pin left it: it keeps the reader at the bottom and goes down again if
 * the content grew. Any other place while it is awaited is the reader's.
 *
 * Used by: Timeline (its onScroll).
 */
function followScroll(element: HTMLElement, wasAtBottom: boolean): boolean {
  const place = placeOf(element)
  const top = element.scrollTop
  const fromBottom = element.scrollHeight - top - element.clientHeight
  const isMoveDown = wasAtBottom && place.isPinPending && top === place.top
  place.top = top
  place.isPinPending = false
  if (isMoveDown && fromBottom >= AT_BOTTOM_PX) pin(element)
  return isMoveDown || fromBottom < AT_BOTTOM_PX
}

function moveBetweenMessages(event: KeyboardEvent<HTMLDivElement>): void {
  const step = MESSAGE_STEPS[event.key]
  const target = event.target as HTMLElement
  // Typing, menus and toolbars keep their own arrows; Alt+↓ is a shortcut
  // of the page (the next room), not a step
  if (
    !step ||
    hasCommandModifier(event) ||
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
  onResize,
  isHidden = false,
  onPress,
  newBelow,
  mentionJump,
  announcement,
  isCentered = false,
  topInset,
  children
}: TimelineProps): ReactElement {
  const content = useRef<HTMLDivElement>(null)
  const told = useRef(onScroll)
  told.current = onScroll
  const resized = useRef(onResize)
  resized.current = onResize
  // A message takes its height once on screen (off screen it is a box of
  // 64 px, see MessageBubble) and the list shrinks when the composer grows:
  // neither moves a reader away from the bottom
  useEffect(() => {
    const element = scroller.current
    if (!element || !content.current) return
    const observer = new ResizeObserver(() => {
      // Put away (display none, a narrow screen showing the info): the
      // reader has not moved
      if (element.clientHeight === 0) return
      if (atBottom.current) {
        pin(element)
        return
      }
      resized.current?.()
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
    // Its scroll bar shows while it scrolls: a mark on the element, no render
    const hideBar = showBarOnScroll(element)
    return () => {
      observer.disconnect()
      hideBar()
    }
  }, [scroller, atBottom])

  return (
    // The button stays over the list, out of what scrolls
    <Box
      sx={theme => ({
        flex: 1,
        minHeight: 0,
        position: 'relative',
        // Runs under the composer that floats over it
        [`${FLOATS} > &`]: { mb: `calc(-1 * ${COMPOSER_HEIGHT})` },
        display: isHidden ? 'none' : 'flex',
        flexDirection: 'column',
        // The mask of the scroller fades its own wallpaper too: this one,
        // fixed like it, shows through the faded band
        ...wallpaper(theme)
      })}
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
          atBottom.current = followScroll(event.currentTarget, atBottom.current)
          markFaded(event.currentTarget)
          onScroll?.(atBottom.current)
        }}
        sx={theme => ({
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          // Size container named `timeline`: what sits in the conversation
          // follows the width of the column (`@container timeline (…)`), not
          // of the window
          containerType: 'inline-size',
          containerName: 'timeline',
          // Under a header the top fades always; the bottom only while more
          // lies below: at the very bottom nothing is cut, and the 8 px
          // under the last message stay as they are
          maskImage: fadeMask(topInset, undefined),
          '&[data-faded]': { maskImage: fadeMask(topInset, EDGE_FADE_PX) },
          // The composer floats over the bottom: the messages pass behind it
          [`${FLOATS} &[data-faded]`]: {
            maskImage: fadeMask(topInset, PAGE_FADE_PX)
          },
          pt:
            topInset === undefined
              ? 2
              : `${String(topInset + BELOW_HEADER_PX)}px`,
          // As much as the top, so that a centred card stays in the middle
          pb: isCentered ? 2 : 0,
          // The scroll bar keeps its place and its width, painted only while
          // the list scrolls: a bar that came and went moved the messages
          ...barShownOnScroll,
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
        {/* The space under the last message is the content's alone: a
          scrolling flex box may drop its own padding at the end */}
        <Box
          ref={content}
          // Under the last message: 8 px, and what the composer that floats
          // over needs beyond the room of the thread tabs: both are measured
          // from the page bottom and that room already counts the composer
          sx={theme => ({
            flexShrink: 0,
            pb: 1,
            [`${FLOATS} &`]: {
              pb: `calc(${theme.spacing(1)} + max(0px, ${COMPOSER_HEIGHT} - var(${FLOATING_WINDOWS_GAP}, 0px)))`
            }
          })}
        >
          {children}
          {/* Inside the observed content: a reader at the bottom stays
            there when the tabs of the thread windows take their room */}
          <FloatingWindowsGap />
        </Box>
        {isCentered ? <Box sx={{ flex: 1 }} /> : null}
        <LiveStatus text={announcement ?? ''} />
      </Box>
      <FloatingButtons
        newBelow={newBelow}
        mentionJump={mentionJump}
        scroller={scroller}
      />
    </Box>
  )
}
