// Local design system: the frame of the chat screen, as in the Twake Space
// mockups: grey side panes, a white main area, no gap between them. On a
// phone the panes stack: one shows at a time. F6 moves between them.
// Candidate for twake-ui.
import {
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

/** The pane a phone shows; the others wait behind it. */
export type ShellPane = 'start' | 'main' | 'end'

export interface ChatShellProps {
  /** Shown above the panes (a security notice). */
  banner?: ReactNode
  /** Navigation pane. */
  start: ReactNode
  main: ReactNode
  /** Side pane, hidden when absent. */
  end?: ReactNode
  /** On a narrow screen, the one pane shown. */
  narrowPane?: ShellPane
  /** Names of the regions for screen readers. */
  labels: { start: string; main: string; end: string }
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
  banner,
  start,
  main,
  end,
  narrowPane = 'start',
  labels
}: ChatShellProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  const regions = useRef<(HTMLElement | null)[]>([null, null, null])
  const narrow = theme.breakpoints.down('md')
  const shownWhenNarrow = (pane: ShellPane): object => ({
    [narrow]:
      pane === narrowPane
        ? { display: 'flex', width: '100%', flex: 1 }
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
      {banner}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <Box
          component="nav"
          aria-label={labels.start}
          tabIndex={-1}
          ref={(element: HTMLElement | null) => {
            regions.current[0] = element
          }}
          sx={{ ...sidePane, width: 280, ...shownWhenNarrow('start') }}
        >
          {start}
        </Box>
        <Box
          component="main"
          aria-label={labels.main}
          tabIndex={-1}
          ref={(element: HTMLElement | null) => {
            regions.current[1] = element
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
              regions.current[2] = element
            }}
            sx={{ ...sidePane, width: 360, ...shownWhenNarrow('end') }}
          >
            {end}
          </Box>
        ) : null}
      </Box>
    </Box>
  )
}
