// Local design system: the frame of the chat screen: the app bar above, then
// the list with the bottom bar under it, the conversation and the side pane, each
// a card of its own on the grey of the frame, as Discord sets its windows
// apart. On a phone the panes stack: one shows at
// a time. F6 moves between them; a skip link, first on the page, leads to
// the conversation past the list. Inside Twake Space (`data-embedded` on the
// root, set once by the page that starts the app) the page is the paper of
// the theme alone, no card: Space draws the frame (ADR 010 of Twake Space).
// Candidate for twake-ui.
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import {
  Box,
  OverlayPortal,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'

import { FloatingWindowsGap } from '../FloatingWindow/FloatingWindowsGap'
import { claimsEscape, isFreeEscape } from '../escapeKey'
import { arriving, EASE_DRAWER } from '../motion'
import { barShownOnScroll, showBarOnScroll } from '../scrollbarOnScroll'
import { visuallyHidden } from '../visuallyHidden'
import { MIN_CONVERSATION_WIDTH, PANE_GAPS, PANE_WIDTH } from './layout'

const EMBEDDED = 'html[data-embedded] &'

/** The pane a phone shows; the others wait behind it. */
export type ShellPane = 'start' | 'main' | 'end'

export interface ChatShellProps {
  /** The app bar, full width at the top: a `header`, the banner of the page. */
  appBar?: ReactNode
  /** Shown above the panes (a security notice). */
  banner?: ReactNode
  /** The bottom bar, under `start`; on a phone, shown with `start` only. */
  bottomBar?: ReactNode
  /** Navigation pane: the room list. */
  start?: ReactNode
  main: ReactNode
  /** Side pane, hidden when absent. */
  end?: ReactNode
  /** On a narrow screen, the one pane shown. */
  narrowPane?: ShellPane
  /** On a large screen, the room list is put away (a call takes its place). */
  isStartFolded?: boolean
  /**
   * Closes `end`. Escape calls it while the pane overlays the conversation
   * (a viewport too narrow for the list, the conversation and the pane) and
   * on a phone, where the pane is a modal dialog over the whole viewport.
   */
  onEndClose?: () => void
  /**
   * Names of the regions for screen readers. `skip`: the link, first on the
   * page and shown on focus, to the messages past the room list.
   */
  labels: {
    start: string
    main: string
    end: string
    bottomBar?: string
    skip?: string
  }
}

/** Focus the next region (or the previous one), as F6 does in browsers. */
function cycleRegions(
  regions: readonly (HTMLElement | null)[],
  backwards: boolean
): void {
  const present = regions.filter(
    (region): region is HTMLElement =>
      region !== null && region.offsetParent !== null
  )
  if (present.length === 0) return
  // The last one that holds the focus: the bottom bar lies inside the list
  const current = present.findLastIndex(region =>
    region.contains(document.activeElement)
  )
  const step = backwards ? present.length - 1 : 1
  const next = present[(current + step) % present.length] ?? present[0]
  next?.focus()
}

/**
 * Draws its children on the overlay page of Twake Space while `isModal`
 * (OverlayPortal: in place when there is no overlay), in place otherwise.
 *
 * Used by: ChatShell (the side pane on a phone)
 */
function PanePortal({
  isModal,
  children
}: {
  isModal: boolean
  children: ReactNode
}): ReactElement {
  return isModal ? <OverlayPortal>{children}</OverlayPortal> : <>{children}</>
}

export function ChatShell({
  appBar,
  banner,
  bottomBar,
  start,
  main,
  end,
  narrowPane = 'start',
  isStartFolded = false,
  onEndClose,
  labels
}: ChatShellProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  // In the order of F6: app bar, list, bottom bar, conversation, side pane
  const regions = useRef<(HTMLElement | null)[]>([null, null, null, null, null])
  const narrow = theme.breakpoints.down('md')
  const wide = theme.breakpoints.up('md')
  // On a phone the one pane shown is the main landmark of the page (the
  // conversation, hidden behind the list, cannot be): a role, not another
  // element, so that nothing is made again when the pane changes
  const isNarrow = useMediaQuery(narrow)
  // Between 769 px and what list + conversation + pane need, the pane floats
  // over the conversation at its own width, rather than squeezing it. Inside
  // Twake Space there is no list: conversation + pane always fit.
  const overlayBelow =
    start && !isStartFolded
      ? PANE_WIDTH + PANE_WIDTH + MIN_CONVERSATION_WIDTH + PANE_GAPS
      : 0
  const overlayQuery = `(min-width:${String(theme.breakpoints.values.md)}px) and (max-width:${String(overlayBelow - 0.05)}px)`
  const isOverlaid = useMediaQuery(overlayQuery) && overlayBelow > 0
  const hasEnd = end !== undefined && end !== null
  // On a phone the side pane covers the viewport edge to edge: a modal dialog
  // (#1033, D710), the rest of the page is inert behind it
  const isEndModal = isNarrow && narrowPane === 'end' && hasEnd
  const behind = isEndModal ? { inert: true } : {}
  // The document the side pane is drawn in: the overlay page of Twake Space
  // when it is a phone modal there, which is another document than the app's,
  // so its keys never reach `document`
  const [endDocument, setEndDocument] = useState<Document | null>(null)
  const closesOnEscape =
    (isOverlaid || isEndModal) && hasEnd && onEndClose !== undefined
  useEffect(() => {
    if (!closesOnEscape) return
    const close = (event: globalThis.KeyboardEvent): void => {
      // Not the Escape of a menu, a dialog or a field that already used it
      // (the pane itself is a dialog on a phone: it does not count)
      if (isFreeEscape(event, regions.current[4] ?? null)) onEndClose()
    }
    const page = endDocument ?? document
    page.addEventListener('keydown', close)
    return () => {
      page.removeEventListener('keydown', close)
    }
  }, [closesOnEscape, onEndClose, endDocument])
  // A phone modal takes the focus when it opens, unless its content (the
  // title of the pane) already did
  useEffect(() => {
    const pane = regions.current[4]
    if (isEndModal && pane && !pane.contains(pane.ownerDocument.activeElement))
      pane.focus()
  }, [isEndModal, endDocument])
  // The side pane shows its scroll bar while it scrolls. An Effect, not its
  // ref: that ref is made again at each render, which would drop the bar
  const showsEnd = Boolean(end)
  useEffect(() => {
    const pane = regions.current[4]
    return showsEnd && pane ? showBarOnScroll(pane) : undefined
  }, [showsEnd])
  const mainRole = (pane: ShellPane): 'main' | undefined =>
    isNarrow && narrowPane === pane && pane !== 'main' ? 'main' : undefined
  const shownWhenNarrow = (pane: ShellPane, extra: object = {}): object => ({
    [narrow]:
      pane === narrowPane
        ? { display: 'flex', width: '100%', flex: 1, minWidth: 0, ...extra }
        : { display: 'none' }
  })
  // The side pane on a phone: over the app bar, out to the screen edges, its
  // content kept clear of the notch and the home bar. It scrolls alone and
  // keeps the scroll from chaining to the page.
  const fullScreen = {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 'modal',
    boxSizing: 'border-box',
    overscrollBehavior: 'contain',
    paddingTop: 'env(safe-area-inset-top)',
    paddingRight: 'env(safe-area-inset-right)',
    paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)',
    paddingLeft: 'env(safe-area-inset-left)'
  }
  const sidePane = {
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    overflowY: 'auto',
    backgroundColor: palette.background.default,
    '&:focus-visible': { outline: 2, outlineOffset: -2 }
  } as const
  // On a large screen, the panes are square, 4 px apart and from the app
  // bar, flush with the edges of the page (Twake Matrix Figma, « chat »
  // 43810:35836): no more rounded cards
  const card = {
    [wide]: { mt: 0.5 },
    // The paper here, not in `sidePane`: `card` is spread after it, so its
    // `EMBEDDED` key would replace one set there
    [EMBEDDED]: { mt: 0, backgroundColor: palette.background.paper }
  }

  return (
    <Box
      sx={{
        height: '100%',
        boxSizing: 'border-box',
        // Under the consent bar while it is up (ConsentBar)
        paddingBottom: 'var(--consent-bar-space, 0px)',
        display: 'flex',
        flexDirection: 'column'
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'F6') return
        event.preventDefault()
        cycleRegions(regions.current, event.shiftKey)
      }}
    >
      {labels.skip ? (
        <Box
          component="a"
          // A link to an anchor: axe takes it for a skip link, outside the
          // landmarks
          href="#conversation"
          data-testid="skip-to-conversation"
          onClick={event => {
            event.preventDefault()
            // The messages when a room is open, the conversation pane else
            const conversation = regions.current[3]
            const target =
              conversation?.querySelector<HTMLElement>('[role="log"]') ??
              conversation
            target?.focus()
          }}
          sx={{
            ...visuallyHidden,
            '&:focus': {
              position: 'fixed',
              top: 8,
              left: 8,
              zIndex: 'tooltip',
              width: 'auto',
              height: 'auto',
              margin: 0,
              clip: 'auto',
              px: 2,
              py: 1,
              borderRadius: '12px',
              backgroundColor: palette.background.paper,
              color: palette.primary.main,
              outline: 2,
              boxShadow: 4
            }
          }}
        >
          {labels.skip}
        </Box>
      ) : null}
      {appBar ? (
        <Box
          data-testid="app-bar-region"
          {...behind}
          tabIndex={-1}
          ref={(element: HTMLElement | null) => {
            regions.current[0] = element
          }}
          sx={{
            flexShrink: 0,
            '&:focus-visible': { outline: 2, outlineOffset: -2 }
          }}
        >
          {appBar}
        </Box>
      ) : null}
      {banner}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          // The side pane arrives from a few pixels further right; down, a
          // hidden absolute text at the foot of a long pane (LiveStatus)
          // would make the whole page scroll
          overflow: 'clip',
          backgroundColor: palette.background.default,
          position: 'relative',
          [wide]: { gap: 0.5 },
          [EMBEDDED]: {
            backgroundColor: palette.background.paper,
            gap: 0,
            pr: 0,
            pb: 0
          }
        }}
      >
        {start ? (
          <Box
            // A box with the role of a landmark, which changes on a phone
            // (`main` is not allowed on a `nav`)
            role={mainRole('start') ?? 'navigation'}
            {...behind}
            aria-label={labels.start}
            tabIndex={-1}
            ref={(element: HTMLElement | null) => {
              regions.current[1] = element
            }}
            sx={{
              ...sidePane,
              // White beside the grey rail, as the Flutter Twake Chat
              backgroundColor: palette.background.paper,
              width: PANE_WIDTH,
              ...card,
              ...(isStartFolded && { [wide]: { display: 'none' } }),
              ...shownWhenNarrow('start'),
              // The list scrolls above the bar, which stays at the bottom
              overflowY: 'hidden',
              flexDirection: 'column'
            }}
          >
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {start}
            </Box>
            {bottomBar ? (
              <Box
                component="nav"
                aria-label={labels.bottomBar}
                tabIndex={-1}
                ref={(element: HTMLElement | null) => {
                  regions.current[2] = element
                }}
                sx={{
                  flexShrink: 0,
                  borderTop: 1,
                  borderColor: palette.divider,
                  '&:focus-visible': { outline: 2, outlineOffset: -2 }
                }}
              >
                {bottomBar}
              </Box>
            ) : null}
          </Box>
        ) : null}
        <Box
          component="main"
          id="conversation"
          {...behind}
          aria-label={labels.main}
          tabIndex={-1}
          ref={(element: HTMLElement | null) => {
            regions.current[3] = element
          }}
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            // The timeline scrolls inside; a side pane scrolls itself, so the
            // card above sets no overflow (it would hide the side pane's)
            overflow: 'hidden',
            backgroundColor: palette.background.paper,
            '&:focus-visible': { outline: 2, outlineOffset: -2 },
            ...card,
            ...shownWhenNarrow('main')
          }}
        >
          {main}
        </Box>
        {end ? (
          // On a phone inside Twake Space `fixed` is relative to the frame,
          // under its top bar: the modal is drawn on the overlay page, which
          // Twake Space makes full (#1033). Elsewhere it stays in place.
          <PanePortal isModal={isEndModal}>
            <Box
              role={isEndModal ? 'dialog' : 'complementary'}
              aria-modal={isEndModal ? true : undefined}
              aria-label={labels.end}
              // Over the conversation, its Escape comes before the one of
              // whatever it covers (an expanded thread)
              {...(closesOnEscape ? claimsEscape : {})}
              tabIndex={-1}
              ref={(element: HTMLElement | null) => {
                regions.current[4] = element
                setEndDocument(element?.ownerDocument ?? null)
              }}
              sx={{
                ...sidePane,
                ...barShownOnScroll,
                // Scrolls down only: what arrives from the side, or a title
                // read by screen readers, never adds a bar across
                overflowX: 'hidden',
                // Room under the last row at the end of the scroll
                pb: 2,
                width: PANE_WIDTH,
                ...card,
                ...(overlayBelow > 0 && {
                  [`@media ${overlayQuery}`]: {
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 2,
                    backgroundColor: palette.background.paper,
                    boxShadow: 8
                  }
                }),
                // Inside Twake Space what scrolls keeps 16 px from the right
                // and bottom edges of the frame, and a line sets it apart from
                // the conversation, as the members panel beside the Feed.
                // `&&`: a key of its own, over the `EMBEDDED` one of `card`
                [`${EMBEDDED}&`]: {
                  [wide]: {
                    mr: 2,
                    mb: 2,
                    borderLeft: 1,
                    borderColor: palette.divider
                  }
                },
                // Slides in when it opens; changing what it shows does not
                // replay it
                ...arriving('translateX(16px)', 200, EASE_DRAWER),
                ...shownWhenNarrow('end', fullScreen)
              }}
            >
              {end}
              {/* Its end clears the tabs of the thread windows */}
              <FloatingWindowsGap />
            </Box>
          </PanePortal>
        ) : null}
      </Box>
    </Box>
  )
}
