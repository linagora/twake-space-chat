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
        bottom: `calc(16px + var(${FLOATING_WINDOWS_GAP}, 0px))`,
        // Left of an open window that would cover them, or in a row above
        right: `var(${FLOATING_WINDOWS_ASIDE}, 16px)`,
        display: 'flex',
        flexDirection: `var(${FLOATING_WINDOWS_FLOW}, column)`,
        alignItems: 'center',
        gap: 1.5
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
