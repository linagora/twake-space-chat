// Local design system: the pinned message shown under the header of a
// conversation (Clément, 2026-11-28, banner « A3 »): on the left a vertical
// stepper, one segment per pin (4 at most, as Telegram), the shown one
// solid; « Pinned message », a separate « 1/5 », and its text on one line.
// The content is the button: its hover hugs it, as the title of the
// conversation header does, and the bar around it keeps its colour. An
// action (the list of them all) sits on its right, outside the button; with
// `menu` the button opens a menu under it (« M1 »), whose rows the caller gives.
// Candidate for twake-ui.
import { useState, type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Menu } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { tabularNums } from '@/ds/text'

/** As Telegram: more pins scroll the window of segments. */
const MAX_SEGMENTS = 4

/**
 * The banner of the pinned message shown in a conversation.
 *
 * How it works: a full-width bar holds a button as wide as its content
 * (stepper, title, text); the segments shown are a window of at most 4 that
 * follows the active one. Its name is an `aria-label` of plain words
 * (title, « 1 of 5 », text). With `menu`, the button opens a menu anchored
 * under it (aria-haspopup, aria-expanded); the button is kept in state by a
 * callback ref to be that anchor. Used by: PinnedBar.
 */
export function PinnedBanner({
  title,
  counter,
  text,
  spokenText,
  count,
  index,
  onClick,
  action,
  menu,
  'data-testid': testId
}: {
  /** « Pinned message ». */
  title: string
  /**
   * « 1/5 » beside the title, when several are pinned, and the words a
   * screen reader says instead (« 1 of 5 »: « 1/5 » is read as a date).
   */
  counter?: { text: string; spoken: string }
  text: ReactNode
  /** `text` as plain words, for the name of the button. */
  spokenText: string
  /** How many are pinned, and the position of the shown one (from 0). */
  count: number
  index: number
  onClick: () => void
  /** On the right of the bar, not inside its button: the list of them all. */
  action?: ReactNode
  /** The menu the click opens: its name, its rows, header and foot included. */
  menu?: {
    isOpen: boolean
    onClose: () => void
    label: string
    content: ReactNode
  }
  'data-testid'?: string
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const first = Math.max(0, index - (MAX_SEGMENTS - 1))
  const shown = Math.min(count, MAX_SEGMENTS)
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 0.5,
        borderBottom: 1,
        borderColor: 'divider',
        backgroundColor: 'background.paper'
      }}
    >
      <ButtonBase
        ref={setAnchor}
        onClick={onClick}
        // Named in words: its content would read « 1/5 » as a date
        aria-label={[title, counter?.spoken, spokenText]
          .filter(Boolean)
          .join(', ')}
        data-testid={testId}
        {...(menu
          ? { 'aria-haspopup': 'menu' as const, 'aria-expanded': menu.isOpen }
          : {})}
        sx={{
          // The values of the title button of PaneHeader
          minWidth: 0,
          maxWidth: '100%',
          px: 1,
          py: 0.25,
          gap: 1.5,
          borderRadius: '12px',
          textAlign: 'left',
          [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
        }}
      >
        <Box
          aria-hidden
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
            width: 3,
            alignSelf: 'stretch'
          }}
        >
          {Array.from({ length: shown }, (_, offset) => {
            const isActive = first + offset === index
            return (
              <Box
                key={first + offset}
                data-testid="pinned-segment"
                aria-current={isActive || undefined}
                sx={{
                  flex: 1,
                  borderRadius: '2px',
                  bgcolor: 'primary.main',
                  opacity: isActive ? 1 : 0.3
                }}
              />
            )
          })}
        </Box>
        <Box sx={{ minWidth: 0, typography: 'body2' }}>
          <Box sx={{ display: 'flex', gap: 0.75 }}>
            <Box sx={{ fontWeight: 500, color: 'primary.main' }}>{title}</Box>
            {counter ? (
              <Box sx={{ color: 'text.secondary' }}>{counter.text}</Box>
            ) : null}
          </Box>
          <Box
            sx={{
              color: 'text.primary',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {text}
          </Box>
        </Box>
      </ButtonBase>
      {action ? <Box sx={{ ml: 'auto', flexShrink: 0 }}>{action}</Box> : null}
      {menu ? (
        <Menu
          anchorEl={anchor}
          open={menu.isOpen && anchor !== null}
          onClose={menu.onClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          slotProps={{
            // Inside a 320 px screen: the gutters of the Popover (16 px)
            // off its width, MUI then places it within them
            paper: { sx: { width: 340, maxWidth: 'calc(100% - 32px)' } },
            list: {
              'aria-label': menu.label,
              sx: {
                // Its header touches the top, no gap of paper above it, and
                // has no band of its own: the colour of the menu
                pt: 0,
                '& .MuiListSubheader-root': { backgroundColor: 'transparent' },
                // The numbers: one width, figures of one width, so that
                // the texts of the rows line up
                '& .MuiListItemIcon-root': {
                  width: 36,
                  flexShrink: 0,
                  ...tabularNums
                }
              }
            }
          }}
        >
          {menu.content}
        </Menu>
      ) : null}
    </Box>
  )
}
