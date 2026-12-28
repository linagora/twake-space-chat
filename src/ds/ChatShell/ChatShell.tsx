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

export type ShellPane = 'start' | 'main' | 'end'

export interface ChatShellProps {
  appBar?: ReactNode
  banner?: ReactNode
  bottomBar?: ReactNode
  start?: ReactNode
  main: ReactNode
  end?: ReactNode
  narrowPane?: ShellPane
  isStartFolded?: boolean
  onEndClose?: () => void
  labels: {
    start: string
    main: string
    end: string
    bottomBar?: string
    skip?: string
  }
}

function cycleRegions(
  regions: readonly (HTMLElement | null)[],
  backwards: boolean
): void {
  const present = regions.filter(
    (region): region is HTMLElement =>
      region !== null && region.offsetParent !== null
  )
  if (present.length === 0) return
  const current = present.findLastIndex(region =>
    region.contains(document.activeElement)
  )
  const step = backwards ? present.length - 1 : 1
  const next = present[(current + step) % present.length] ?? present[0]
  next?.focus()
}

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
  const palette = theme.vars.palette
  const regions = useRef<(HTMLElement | null)[]>([null, null, null, null, null])
  const narrow = theme.breakpoints.down('md')
  const wide = theme.breakpoints.up('md')
  const isNarrow = useMediaQuery(narrow)
  const overlayBelow =
    start && !isStartFolded
      ? PANE_WIDTH + PANE_WIDTH + MIN_CONVERSATION_WIDTH + PANE_GAPS
      : 0
  const overlayQuery = `(min-width:${String(theme.breakpoints.values.md)}px) and (max-width:${String(overlayBelow - 0.05)}px)`
  const isOverlaid = useMediaQuery(overlayQuery) && overlayBelow > 0
  const hasEnd = end !== undefined && end !== null
  const isEndModal = isNarrow && narrowPane === 'end' && hasEnd
  const behind = isEndModal ? { inert: true } : {}
  const [endDocument, setEndDocument] = useState<Document | null>(null)
  const closesOnEscape =
    (isOverlaid || isEndModal) && hasEnd && onEndClose !== undefined
  useEffect(() => {
    if (!closesOnEscape) return
    const close = (event: globalThis.KeyboardEvent): void => {
      if (isFreeEscape(event, regions.current[4] ?? null)) onEndClose()
    }
    const page = endDocument ?? document
    page.addEventListener('keydown', close)
    return () => {
      page.removeEventListener('keydown', close)
    }
  }, [closesOnEscape, onEndClose, endDocument])
  useEffect(() => {
    const pane = regions.current[4]
    if (isEndModal && pane && !pane.contains(pane.ownerDocument.activeElement))
      pane.focus()
  }, [isEndModal, endDocument])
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
  const card = {
    [wide]: { mt: 0.5 },
    [EMBEDDED]: { mt: 0, backgroundColor: palette.background.paper }
  }

  return (
    <Box
      sx={{
        height: '100%',
        boxSizing: 'border-box',
        paddingBottom: 'var(--consent-bar-space, 0px)',
        display: 'flex',
        flexDirection: 'column',
        [narrow]: {
          'html[data-teams-tab] & > .MuiAlert-root:has(button ~ button)': {
            flexWrap: 'wrap',
            '& .MuiAlert-message': { flex: '1 1 0' },
            '& .MuiAlert-action': {
              flexBasis: '100%',
              justifyContent: 'flex-end',
              pt: 0
            }
          }
        }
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
          href="#conversation"
          data-testid="skip-to-conversation"
          onClick={event => {
            event.preventDefault()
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
            role={mainRole('start') ?? 'navigation'}
            {...behind}
            aria-label={labels.start}
            tabIndex={-1}
            ref={(element: HTMLElement | null) => {
              regions.current[1] = element
            }}
            sx={{
              ...sidePane,
              backgroundColor: palette.background.paper,
              width: PANE_WIDTH,
              ...card,
              ...(isStartFolded && { [wide]: { display: 'none' } }),
              ...shownWhenNarrow('start'),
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
          <PanePortal isModal={isEndModal}>
            <Box
              role={isEndModal ? 'dialog' : 'complementary'}
              aria-modal={isEndModal ? true : undefined}
              aria-label={labels.end}
              {...(closesOnEscape ? claimsEscape : {})}
              tabIndex={-1}
              ref={(element: HTMLElement | null) => {
                regions.current[4] = element
                setEndDocument(element?.ownerDocument ?? null)
              }}
              sx={{
                ...sidePane,
                ...barShownOnScroll,
                overflowX: 'hidden',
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
                [`${EMBEDDED}&`]: {
                  [wide]: {
                    mr: 2,
                    mb: 2,
                    borderLeft: 1,
                    borderColor: palette.divider
                  }
                },
                ...arriving('translateX(16px)', 200, EASE_DRAWER),
                ...shownWhenNarrow('end', fullScreen)
              }}
            >
              {end}
              <FloatingWindowsGap />
            </Box>
          </PanePortal>
        ) : null}
      </Box>
    </Box>
  )
}
