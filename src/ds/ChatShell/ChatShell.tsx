// Local design system: the frame of the chat screen, as in the Twake Space
// mockups: grey side panes, a white main area, no gap between them; the app
// bar above, the rail on the left. On a phone the panes stack: one shows at
// a time. F6 moves between them.
// Candidate for twake-ui.
import {
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { arriving, EASE_DRAWER } from '../motion'

/** The pane a phone shows; the others wait behind it. */
export type ShellPane = 'start' | 'main' | 'end'

export interface ChatShellProps {
  /** The app bar, full width at the top: the banner landmark of the page. */
  appBar?: ReactNode
  /** Shown above the panes (a security notice). */
  banner?: ReactNode
  /** The rail, left of `start`; on a phone, shown with `start` only. */
  rail?: ReactNode
  /** Navigation pane: the room list. */
  start?: ReactNode
  main: ReactNode
  /** Side pane, hidden when absent. */
  end?: ReactNode
  /** On a narrow screen, the one pane shown. */
  narrowPane?: ShellPane
  /** On a large screen, the room list is put away (a call takes its place). */
  isStartFolded?: boolean
  /** Names of the regions for screen readers. */
  labels: { start: string; main: string; end: string; rail?: string }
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
  const current = present.findIndex(region =>
    region.contains(document.activeElement)
  )
  const step = backwards ? present.length - 1 : 1
  const next = present[(current + step) % present.length] ?? present[0]
  next?.focus()
}

export function ChatShell({
  appBar,
  banner,
  rail,
  start,
  main,
  end,
  narrowPane = 'start',
  isStartFolded = false,
  labels
}: ChatShellProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  // In the order of F6: app bar, rail, list, conversation, side pane
  const regions = useRef<(HTMLElement | null)[]>([null, null, null, null, null])
  const narrow = theme.breakpoints.down('md')
  const wide = theme.breakpoints.up('md')
  const shownWhenNarrow = (pane: ShellPane): object => ({
    [narrow]:
      pane === narrowPane
        ? { display: 'flex', width: '100%', flex: 1, minWidth: 0 }
        : { display: 'none' }
  })
  const sidePane = {
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    overflowY: 'auto',
    backgroundColor: palette.background.default,
    '&:focus-visible': { outline: 2, outlineOffset: -2 }
  } as const

  return (
    <Box
      sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key !== 'F6') return
        event.preventDefault()
        cycleRegions(regions.current, event.shiftKey)
      }}
    >
      {appBar ? (
        <Box
          component="header"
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
          // The side pane arrives from a few pixels further right
          overflowX: 'clip'
        }}
      >
        {rail ? (
          <Box
            component="nav"
            aria-label={labels.rail}
            tabIndex={-1}
            ref={(element: HTMLElement | null) => {
              regions.current[1] = element
            }}
            sx={{
              ...sidePane,
              [narrow]: narrowPane === 'start' ? {} : { display: 'none' }
            }}
          >
            {rail}
          </Box>
        ) : null}
        <Box
          component="nav"
          aria-label={labels.start}
          tabIndex={-1}
          ref={(element: HTMLElement | null) => {
            regions.current[2] = element
          }}
          sx={{
            ...sidePane,
            // White beside the grey rail, as the Flutter Twake Chat
            backgroundColor: palette.background.paper,
            borderRight: 1,
            borderColor: palette.divider,
            width: 384,
            ...(isStartFolded && { [wide]: { display: 'none' } }),
            ...shownWhenNarrow('start')
          }}
        >
          {start}
        </Box>
        <Box
          component="main"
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
            backgroundColor: palette.background.paper,
            '&:focus-visible': { outline: 2, outlineOffset: -2 },
            ...shownWhenNarrow('main')
          }}
        >
          {main}
        </Box>
        {end ? (
          <Box
            component="aside"
            aria-label={labels.end}
            tabIndex={-1}
            ref={(element: HTMLElement | null) => {
              regions.current[4] = element
            }}
            sx={{
              ...sidePane,
              width: 360,
              // Slides in when it opens; changing what it shows does not
              // replay it
              ...arriving('translateX(16px)', 200, EASE_DRAWER),
              ...shownWhenNarrow('end')
            }}
          >
            {end}
          </Box>
        ) : null}
      </Box>
    </Box>
  )
}
