// Local design system: a window over the page, bottom right, apart from the
// panes (a thread): it folds down to its header, or closes. On a phone, the
// whole screen. Not modal: the conversation behind stays usable. Candidate
// for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import {
  THREAD_WINDOW_FOLDED_WIDTH,
  THREAD_WINDOW_WIDTH
} from '../ChatShell/layout'
import { arriving, EASE_DRAWER } from '../motion'

export function FloatingWindow({
  label,
  header,
  isMinimized,
  children,
  'data-testid': testId
}: {
  /** Names the window: « Thread ». */
  label: string
  /** Always shown, with the buttons to fold and to close. */
  header: ReactNode
  /** Only the header shows; the content stays mounted (its draft, its scroll). */
  isMinimized: boolean
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  const theme = useTheme()
  const narrow = theme.breakpoints.down('md')
  return (
    <Box
      role="dialog"
      aria-modal={false}
      aria-label={label}
      data-testid={testId}
      data-minimized={isMinimized}
      sx={{
        position: 'fixed',
        right: 16,
        maxWidth: 'calc(100vw - 32px)',
        ...(isMinimized
          ? // Lowered: a narrow tab flush with the bottom of the screen, as
            // a draft of Gmail, over as little of the page as it can
            {
              bottom: 0,
              width: THREAD_WINDOW_FOLDED_WIDTH,
              borderRadius: '12px 12px 0 0'
            }
          : {
              bottom: 16,
              width: THREAD_WINDOW_WIDTH,
              // Under the header of the room: its buttons stay in reach
              height: 'min(640px, calc(100dvh - 180px))',
              borderRadius: 3
            }),
        // Over the panes, under the menus and dialogs it opens
        zIndex: theme.zIndex.drawer,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: 8,
        // The shadow hardly shows on the dark scheme: a line draws the edge
        border: 1,
        borderColor: 'divider',
        ...(isMinimized && { borderBottom: 0 }),
        backgroundColor: theme.vars.palette.background.paper,
        // Rises from the bottom edge it sits on, as the side pane slides in
        // (D34); folding and closing stay instant
        ...arriving('translateY(16px)', 200, EASE_DRAWER),
        [narrow]: isMinimized
          ? { left: 0, right: 0, width: 'auto', maxWidth: 'none' }
          : {
              inset: 0,
              width: 'auto',
              maxWidth: 'none',
              height: 'auto',
              borderRadius: 0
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
