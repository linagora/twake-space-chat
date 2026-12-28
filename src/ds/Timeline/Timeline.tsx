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
import { AT_BOTTOM_PX, type StuckTrigger, watchStuck } from './stuckWatch'
import {
  BELOW_HEADER_PX,
  EDGE_FADE_PX,
  PAGE_FADE_PX,
  cutMask,
  fadeMask,
  markFaded
} from './timelineFade'

export const COMPOSER_HEIGHT_VAR = '--composer-height'
export const COMPOSER_FLOATS_ATTR = 'data-composer-floats'
const FLOATS = `[${COMPOSER_FLOATS_ATTR}]`
const COMPOSER_HEIGHT = `var(${COMPOSER_HEIGHT_VAR}, 0px)`

/**
 * Scroll anchoring would move the view when a read receipt changes place
 * without changing the height, so it is off while the reader is at the bottom.
 */
function markAtBottom(element: HTMLElement, isAtBottom: boolean): void {
  element.toggleAttribute('data-at-bottom', isAtBottom)
}

export interface TimelineProps {
  label: string
  scroller: RefObject<HTMLDivElement | null>
  atBottom: RefObject<boolean>
  onScroll?: (isAtBottom: boolean) => void
  onResize?: () => void
  onStuck?: (trigger: StuckTrigger) => void
  isHidden?: boolean
  onPress?: () => void
  newBelow?: FloatingAction
  mentionJump?: FloatingAction
  announcement?: string
  isCentered?: boolean
  topInset?: number
  children: ReactNode
}

const MESSAGE_STEPS: Record<string, (index: number, count: number) => number> =
  {
    ArrowUp: (index, count) => (index < 0 ? count - 1 : Math.max(0, index - 1)),
    ArrowDown: (index, count) => Math.min(count - 1, index + 1),
    Home: () => 0,
    End: (_index, count) => count - 1
  }

interface Place {
  top: number
  isPinPending: boolean
}

const places = new WeakMap<HTMLElement, Place>()

function placeOf(element: HTMLElement): Place {
  let place = places.get(element)
  if (!place) {
    place = { top: 0, isPinPending: false }
    places.set(element, place)
  }
  return place
}

function pin(element: HTMLElement): void {
  const place = placeOf(element)
  const before = element.scrollTop
  element.scrollTop = element.scrollHeight
  place.top = element.scrollTop
  place.isPinPending ||= place.top !== before
}

export function moveToBottom(
  element: HTMLElement,
  atBottom: RefObject<boolean>
): void {
  atBottom.current = true
  markAtBottom(element, true)
  pin(element)
}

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
  onStuck,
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
  const stuck = useRef(onStuck)
  stuck.current = onStuck
  useEffect(() => {
    const element = scroller.current
    if (!element || !content.current) return
    markAtBottom(element, atBottom.current)
    const watch = watchStuck(element, atBottom, pin, () => stuck.current)
    const observer = new ResizeObserver(() => {
      if (element.clientHeight === 0) return
      markAtBottom(element, atBottom.current)
      if (atBottom.current) {
        pin(element)
        watch.afterResize()
        return
      }
      resized.current?.()
      const fromBottom =
        element.scrollHeight - element.scrollTop - element.clientHeight
      if (fromBottom < AT_BOTTOM_PX) {
        atBottom.current = true
        markAtBottom(element, true)
        told.current?.(true)
      }
    })
    observer.observe(element)
    observer.observe(content.current)
    const hideBar = showBarOnScroll(element)
    return () => {
      watch.stop()
      observer.disconnect()
      hideBar()
    }
  }, [scroller, atBottom])

  return (
    <Box
      sx={theme => ({
        flex: 1,
        minHeight: 0,
        position: 'relative',
        [`${FLOATS} > &`]: { mb: `calc(-1 * ${COMPOSER_HEIGHT})` },
        display: isHidden ? 'none' : 'flex',
        flexDirection: 'column',
        ...wallpaper(theme)
      })}
    >
      <Box
        ref={scroller}
        data-testid="timeline"
        role="log"
        aria-live="off"
        tabIndex={0}
        aria-label={label}
        aria-keyshortcuts="ArrowUp ArrowDown Home End"
        onKeyDown={moveBetweenMessages}
        onPointerDown={onPress}
        onScroll={event => {
          atBottom.current = followScroll(event.currentTarget, atBottom.current)
          markFaded(event.currentTarget)
          onScroll?.(atBottom.current)
          markAtBottom(event.currentTarget, atBottom.current)
        }}
        sx={theme => ({
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          containerType: 'inline-size',
          containerName: 'timeline',
          maskImage: fadeMask(topInset, undefined),
          '&[data-at-bottom]': { overflowAnchor: 'none' },
          '&[data-faded]': { maskImage: fadeMask(topInset, EDGE_FADE_PX) },
          [`${FLOATS} &[data-faded]`]: {
            maskImage: fadeMask(topInset, PAGE_FADE_PX)
          },
          'html[data-teams-tab] &&': { maskImage: cutMask(topInset) },
          'html[data-teams-tab] &&[data-faded]': {
            maskImage: cutMask(topInset, COMPOSER_HEIGHT)
          },
          pt:
            topInset === undefined
              ? 2
              : `${String(topInset + BELOW_HEADER_PX)}px`,
          pb: isCentered ? 2 : 0,
          ...barShownOnScroll,
          ...wallpaper(theme),
          'html[data-embedded] &&': {
            mx: 2,
            '& [data-message], & [role="separator"]': { px: 0 }
          },
          display: 'flex',
          flexDirection: 'column'
        })}
      >
        <Box sx={{ flex: 1 }} />
        <Box
          ref={content}
          sx={theme => ({
            flexShrink: 0,
            pb: 1,
            [`${FLOATS} &`]: {
              pb: `calc(${theme.spacing(1)} + max(0px, ${COMPOSER_HEIGHT} - var(${FLOATING_WINDOWS_GAP}, 0px)))`
            }
          })}
        >
          {children}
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
