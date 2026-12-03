// Local design system: the pinned message shown under the header of a
// conversation (Clément, 2026-11-28, banner « A3 »): on the left a vertical
// stepper, one segment per pin (4 at most, as Telegram), the shown one
// solid; « Pinned message », a separate « 1/5 », and its text on one line.
// The content is the button: its hover hugs it, as the title of the
// conversation header does, and the bar around it keeps its colour. An
// action (the list of them all) sits on its right, outside the button; with
// `menu` the button opens a menu under it (« M1 »), whose rows the caller gives.
// With `onStep` the wheel over the whole bar browses the pins: the text
// arrives from below going down, from above going up (D34).
// Candidate for twake-ui.
import { useState, type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase, Menu, keyframes } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { EASE_OUT, arriving } from '@/ds/motion'
import { tabularNums } from '@/ds/text'

import { useWheelStep } from './useWheelStep'

/** As Telegram: more pins scroll the window of segments. */
const MAX_SEGMENTS = 4
/** The new text arrives from this far, in this time (D34: under 300 ms). */
const ARRIVE_PX = 8
const ARRIVE_MS = 180

/** First segment of the window of at most `MAX_SEGMENTS` that follows `index`. */
export const windowStart = (index: number): number =>
  Math.max(0, index - (MAX_SEGMENTS - 1))

/**
 * The banner of the pinned message shown in a conversation.
 *
 * How it works: a full-width bar holds a button as wide as its content
 * (stepper, title, text); the segments shown are a window of at most 4 that
 * follows the active one, fading as it moves. A wheel on the bar calls
 * `onStep` (see `useWheelStep`). The text line is keyed by `lineKey` (the
 * id of the shown pin, so a pin added elsewhere does not redraw it) and
 * arrives by transform and opacity only when `arriveWay` is given, from
 * below (1) or above (-1). Its name is an `aria-label` of plain words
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
  lineKey,
  arriveWay,
  slideWay,
  onClick,
  onStep,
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
  /** Identifies the shown pin: the text line is drawn again when it changes. */
  lineKey: string
  /** Only when the user stepped to this pin: 1 arrives from below, -1 above. */
  arriveWay?: 1 | -1
  /** Only when that step moved the window of segments: they slide this way. */
  slideWay?: 1 | -1
  onClick: () => void
  /** The wheel over the bar: +1 going down, -1 going up. */
  onStep?: (delta: 1 | -1) => void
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
  const onWheel = useWheelStep(onStep)
  return (
    <Box
      onWheel={onWheel}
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
          textAlign: 'start',
          [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
        }}
      >
        <Segments count={count} index={index} slideWay={slideWay} />
        <Box sx={{ minWidth: 0, typography: 'body2' }}>
          <Box sx={{ display: 'flex', gap: 0.75 }}>
            <Box sx={{ fontWeight: 500, color: 'primary.main' }}>{title}</Box>
            {counter ? (
              <Box sx={{ color: 'text.secondary' }}>{counter.text}</Box>
            ) : null}
          </Box>
          {/* Clips the arriving line in its place: no overlap with the title */}
          <Box sx={{ overflow: 'hidden' }}>
            <Box
              key={lineKey}
              dir="auto"
              sx={{
                color: 'text.primary',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                ...(arriveWay
                  ? arriving(
                      `translateY(${String(arriveWay * ARRIVE_PX)}px)`,
                      ARRIVE_MS
                    )
                  : {})
              }}
            >
              {text}
            </Box>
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

/**
 * The place of the banner before its pins are known: the same bar and button
 * boxes around two empty lines, so it has the height of the real one. Inert:
 * no button, no focus, nothing for a screen reader. Used by: PinnedBar.
 */
export function PinnedBannerPlaceholder(): ReactElement {
  return (
    <Box
      aria-hidden
      data-testid="pinned-banner"
      sx={{
        px: 2,
        py: 0.5,
        borderBottom: 1,
        borderColor: 'divider',
        backgroundColor: 'background.paper'
      }}
    >
      <Box sx={{ px: 1, py: 0.25, typography: 'body2' }}>
        <Box>&nbsp;</Box>
        <Box>&nbsp;</Box>
      </Box>
    </Box>
  )
}

/**
 * The vertical stepper: one segment per pin, the active one solid. Shows a
 * window of at most `MAX_SEGMENTS` that follows `index`. Hidden from screen
 * readers: the counter says it in words. When `slideWay` is given the
 * window just moved by a wheel step: the strip, keyed by its first segment,
 * is drawn again and slides in by one slot from below (1) or above (-1), by
 * `transform` alone (a fade would make the faint segments blink), in the time
 * and on the curve of the text line. Used by: PinnedBanner.
 */
function Segments({
  count,
  index,
  slideWay
}: {
  count: number
  index: number
  slideWay?: 1 | -1
}): ReactElement {
  const first = windowStart(index)
  return (
    // Clips the strip while it slides, so it stays in its own column;
    // flexShrink 0: a flex child of the button, it would otherwise be
    // squeezed below 1 px beside a long pin
    <Box
      aria-hidden
      sx={{
        width: 3,
        flexShrink: 0,
        alignSelf: 'stretch',
        overflow: 'hidden'
      }}
    >
      <Box
        key={first}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
          height: '100%',
          ...(slideWay && {
            animation: `${keyframes({ from: { transform: `translateY(${String(slideWay * 25)}%)` } })} ${String(ARRIVE_MS)}ms ${EASE_OUT} backwards`
          })
        }}
      >
        {Array.from({ length: Math.min(count, MAX_SEGMENTS) }, (_, offset) => {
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
                opacity: isActive ? 1 : 0.3,
                transition: `opacity 150ms ${EASE_OUT}`
              }}
            />
          )
        })}
      </Box>
    </Box>
  )
}
