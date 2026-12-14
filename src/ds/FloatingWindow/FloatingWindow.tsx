// Local design system: windows over the page, bottom right, apart from the
// panes (threads), side by side as the drafts of Gmail: each folds down to
// its header, or closes. On a phone, the whole screen. Not modal: the
// conversation behind stays usable. Candidate for twake-ui.
import {
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  type RefObject
} from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import {
  THREAD_WINDOW_BOTTOM_OFFSET,
  THREAD_WINDOW_FOLDED_WIDTH,
  THREAD_WINDOW_WIDTH
} from '../ChatShell/layout'
import { FIELD_MAX_VAR } from '../Composer/fieldMax'
import { arriving, EASE_DRAWER } from '../motion'
import { updateFloatingWindowsGaps } from './FloatingWindowsGap'

const CLEARANCE = '--composer-clearance'
const WINDOW_HEIGHT = `min(640px, calc(100dvh - 180px - var(${CLEARANCE}, ${String(THREAD_WINDOW_BOTTOM_OFFSET)}px)))`

/**
 * Writes on `node` the height the room's composer takes from the bottom of
 * the page (it grows with its lines, a reply, the toolbar), so the windows
 * stand above its send button. The composer is the first in the document: the
 * windows come after the room. Then gives what scrolls under the windows the
 * room up to their tabs (`updateFloatingWindowsGaps`).
 */
function useComposerClearance(node: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    let composer: Element | null = null
    let gapsShown = false
    // ponytail: no ResizeObserver (jsdom): the mutations and resizes still run
    const resizes =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    function update(): void {
      const next = document.querySelector('[data-testid="composer"]')
      if (next !== composer) {
        if (composer) resizes?.unobserve(composer)
        if (next) resizes?.observe(next)
        composer = next
      }
      const top = composer?.getBoundingClientRect().top
      if (top === undefined) node.current?.style.removeProperty(CLEARANCE)
      else
        node.current?.style.setProperty(
          CLEARANCE,
          `${String(Math.max(0, Math.round(window.innerHeight - top)) + 8)}px`
        )
      // After the clearance: it moves the windows
      gapsShown = updateFloatingWindowsGaps(node.current, gapsShown)
    }
    // A room opening replaces its composer; a window opens, folds, closes
    const changes = new MutationObserver(update)
    changes.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-minimized']
    })
    window.addEventListener('resize', update)
    // A window arrives from 16 px lower: measured then, the clearance stays
    // 16 px short. Measure again when one lands (its own animation only, not
    // the ones inside it)
    const stack = node.current
    function onLanded(event: AnimationEvent): void {
      if (event.target instanceof Node && event.target.parentNode === stack)
        update()
    }
    stack?.addEventListener('animationend', onLanded)
    update()
    return () => {
      resizes?.disconnect()
      changes.disconnect()
      window.removeEventListener('resize', update)
      stack?.removeEventListener('animationend', onLanded)
      // The windows leave with the screen: so does their room
      updateFloatingWindowsGaps(null, gapsShown)
    }
  }, [node])
}

/** The windows, the first on the right, the others to its left. */
export function FloatingWindowStack({
  children
}: {
  children: ReactNode
}): ReactElement {
  const theme = useTheme()
  const stack = useRef<HTMLDivElement>(null)
  useComposerClearance(stack)
  return (
    <Box
      ref={stack}
      sx={{
        position: 'fixed',
        right: 16,
        // Above the composer of the room, whose send button sits bottom right
        bottom: `var(${CLEARANCE}, ${String(THREAD_WINDOW_BOTTOM_OFFSET)}px)`,
        maxWidth: 'calc(100vw - 32px)',
        display: 'flex',
        flexDirection: 'row-reverse',
        alignItems: 'flex-end',
        gap: 1,
        // Over the panes, under the menus and dialogs they open
        zIndex: theme.zIndex.drawer,
        // The gaps between the windows let the page take the clicks
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto' },
        [theme.breakpoints.down('md')]: {
          left: 0,
          right: 0,
          maxWidth: 'none',
          flexDirection: 'column-reverse',
          alignItems: 'stretch',
          gap: 0
        }
      }}
    >
      {children}
    </Box>
  )
}

/** One window, inside a `FloatingWindowStack`. */
export function FloatingWindow({
  label,
  header,
  isMinimized,
  children,
  onKeyDown,
  'data-testid': testId,
  'data-thread-id': threadId
}: {
  /** Names the window: « Thread ». */
  label: string
  /** Always shown, with the buttons to fold and to close. */
  header: ReactNode
  /** Only the header shows; the content stays mounted (its draft, its scroll). */
  isMinimized: boolean
  children: ReactNode
  /** A key pressed anywhere in the window, the menus it opened included. */
  onKeyDown?: KeyboardEventHandler<HTMLElement>
  'data-testid'?: string
  /** The thread it shows: the key that closes a thread finds the window
   *  holding the keyboard by it (useRoomsScreenKeys). */
  'data-thread-id'?: string
}): ReactElement {
  const theme = useTheme()
  const narrow = theme.breakpoints.down('md')
  return (
    <Box
      role="dialog"
      aria-modal={false}
      aria-label={label}
      data-testid={testId}
      data-thread-id={threadId}
      data-minimized={isMinimized}
      onKeyDown={onKeyDown}
      sx={{
        position: 'relative',
        // Narrower ones share the width of a small screen
        minWidth: 0,
        flexShrink: 1,
        ...(isMinimized
          ? // Folded: a narrow tab, over as little of the page as it can
            {
              width: THREAD_WINDOW_FOLDED_WIDTH,
              borderRadius: 3
            }
          : {
              width: THREAD_WINDOW_WIDTH,
              // Under the header of the room: its buttons stay in reach
              height: WINDOW_HEIGHT,
              // The message field stops 280 px short of the window (header,
              // composer row), so the timeline keeps ~160 px (see DECISION.md, the message field cap)
              [FIELD_MAX_VAR]: `min(60dvh, calc(${WINDOW_HEIGHT} - 280px))`,
              borderRadius: 3
            }),
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: 8,
        // The shadow hardly shows on the dark scheme: a line draws the edge
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper,
        // Rises from the bottom edge it sits on, as the side pane slides in
        // (D34); folding and closing stay instant
        ...arriving('translateY(16px)', 200, EASE_DRAWER),
        [narrow]: isMinimized
          ? // On a phone the tab is full width, above the composer
            {
              width: 'auto',
              borderRadius: '12px 12px 0 0',
              borderBottom: 0
            }
          : {
              position: 'fixed',
              inset: 0,
              width: 'auto',
              maxWidth: 'none',
              height: 'auto',
              // Full screen: the default cap holds
              [FIELD_MAX_VAR]: '60dvh',
              borderRadius: 0,
              // The whole screen: clear of the notch and the rounded corners
              // (D634; 0 elsewhere). No bottom inset: the composer keeps
              // clear of the home bar itself
              paddingTop: 'env(safe-area-inset-top, 0px)',
              paddingRight: 'env(safe-area-inset-right, 0px)',
              paddingLeft: 'env(safe-area-inset-left, 0px)'
            }
      }}
    >
      {header}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: isMinimized ? 'none' : 'flex',
          flexDirection: 'column'
        }}
      >
        {children}
      </Box>
    </Box>
  )
}
