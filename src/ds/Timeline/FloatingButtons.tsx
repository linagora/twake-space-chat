// Local design system: the round buttons over the bottom right of a list of
// messages. Candidate for twake-ui.
import {
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef
} from 'react'

import { Badge, Box } from '@linagora/twake-mui'

import { CANNOT_HOVER } from '@/ds/hover'

import {
  FLOATING_WINDOWS_ASIDE,
  FLOATING_WINDOWS_FLOW,
  FLOATING_WINDOWS_GAP
} from '../FloatingWindow/FloatingWindowsGap'
import { IconAction } from '../IconAction/IconAction'
import { ExpandMore } from '../icons'

/** Px between the bottom of the list and the lower button. */
const STACK_BOTTOM = 16
/** Px between the two buttons (spacing 1.5 of the theme). */
const STACK_GAP = 12
/** An IconAction of the default size of twake-mui: 12 px of padding around an icon of 24 px. */
const BUTTON_SIZE = 12 + 24 + 12
/** The count badge of MUI (20 px high) is centred on the top edge of the upper button. */
const BADGE_OVERHANG = 10

/**
 * The height, in px from the bottom of the list, that the « @ » and « ↓ »
 * buttons can take when both show, badge included. What floats over the same
 * corner starts above it (the feedback button, #1387). The tabs of the
 * thread windows (`FLOATING_WINDOWS_GAP`) raise the stack: not counted here.
 *
 * Used by: ui/FeedbackButton.
 */
export const FLOATING_BUTTONS_HEIGHT =
  STACK_BOTTOM + BUTTON_SIZE + STACK_GAP + BUTTON_SIZE + BADGE_OVERHANG

/** A round button over the bottom right of the list, with a count. */
export interface FloatingAction {
  label: string
  /** Nothing shows for 0. */
  count: number
  /** Joins the name of the button while there is a count. */
  countLabel: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}

/** One of the round buttons over the list, its count on it. */
function FloatingButton({
  action,
  testId,
  children
}: {
  action: FloatingAction
  testId: string
  children: ReactNode
}): ReactElement {
  const { label, count, countLabel, onClick } = action
  return (
    <Badge
      // A zero would stay in the page, hidden
      badgeContent={count || undefined}
      max={99}
      color="primary"
      // The name of the button says it
      slotProps={{ badge: { 'aria-hidden': true } }}
      // Apart from the pill, of the same colour
      sx={theme => ({
        '& .MuiBadge-badge': {
          border: `2px solid ${theme.vars.palette.background.paper}`
        }
      })}
    >
      <IconAction
        // Filled, as in Twake Space: unreadable over messages otherwise
        // The name starts with what the pill says (WCAG 2.5.3). Always
        // set: the icon has no text to name it
        label={count > 0 ? `${label}, ${countLabel}` : label}
        tooltip={label}
        data-testid={testId}
        onClick={onClick}
        sx={theme => ({
          bgcolor: theme.vars.palette.primary.main,
          color: theme.vars.palette.primary.contrastText,
          boxShadow: 2,
          '&:hover': {
            bgcolor: theme.vars.palette.primary.dark,
            [CANNOT_HOVER]: { bgcolor: theme.vars.palette.primary.main }
          }
        })}
      >
        {children}
      </IconAction>
    </Badge>
  )
}

/**
 * The « @ » button. A layout Effect cleanup, which React runs before it takes
 * the button out of the page, moves the keyboard to the list if the button
 * holds it: it would else fall to the top of the page (WCAG 2.4.3).
 */
function MentionButton({
  action,
  scroller
}: {
  action: FloatingAction
  scroller: RefObject<HTMLDivElement | null>
}): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = box.current
    const list = scroller.current
    return () => {
      if (element?.contains(document.activeElement)) list?.focus()
    }
  }, [scroller])
  return (
    <Box ref={box}>
      <FloatingButton action={action} testId="jump-to-mention">
        <Box
          component="span"
          aria-hidden
          // The size of the icon of the button below
          sx={{ width: 24, fontSize: 20, fontWeight: 600, lineHeight: '24px' }}
        >
          @
        </Box>
      </FloatingButton>
    </Box>
  )
}

/**
 * The round buttons, bottom right: « @ » over the arrow down (workshop
 * 2026-10-22); nothing without either.
 *
 * Used by: Timeline.
 */
export function FloatingButtons({
  newBelow,
  mentionJump,
  scroller
}: {
  newBelow: FloatingAction | undefined
  mentionJump: FloatingAction | undefined
  scroller: RefObject<HTMLDivElement | null>
}): ReactElement | null {
  if (!newBelow && !mentionJump) return null
  return (
    <Box
      sx={{
        position: 'absolute',
        // Above the tabs of the thread windows, when they cover the list
        bottom: `calc(${String(STACK_BOTTOM)}px + var(${FLOATING_WINDOWS_GAP}, 0px))`,
        // Above the composer where it floats over the list (the `new` layout, D930):
        // the larger of the two, as the room of the tabs already counts it. The
        // literals are `COMPOSER_FLOATS_ATTR` and `COMPOSER_HEIGHT_VAR` of
        // Timeline.tsx, which imports this file: no import back (a cycle).
        '[data-composer-floats] &': {
          bottom: `calc(${String(STACK_BOTTOM)}px + max(var(${FLOATING_WINDOWS_GAP}, 0px), var(--composer-height, 0px)))`
        },
        // Left of an open window that would cover them, or in a row above
        right: `var(${FLOATING_WINDOWS_ASIDE}, 16px)`,
        display: 'flex',
        flexDirection: `var(${FLOATING_WINDOWS_FLOW}, column)`,
        alignItems: 'center',
        gap: `${String(STACK_GAP)}px`
      }}
    >
      {mentionJump ? (
        <MentionButton action={mentionJump} scroller={scroller} />
      ) : null}
      {newBelow ? (
        <FloatingButton action={newBelow} testId="jump-to-latest">
          <ExpandMore width={24} height={24} fill="currentColor" />
        </FloatingButton>
      ) : null}
    </Box>
  )
}
