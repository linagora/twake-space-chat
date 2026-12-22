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

const STACK_BOTTOM = 16
const STACK_GAP = 12
const BUTTON_SIZE = 12 + 24 + 12
const BADGE_OVERHANG = 10

export const FLOATING_BUTTONS_HEIGHT =
  STACK_BOTTOM + BUTTON_SIZE + STACK_GAP + BUTTON_SIZE + BADGE_OVERHANG

export interface FloatingAction {
  label: string
  count: number
  countLabel: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}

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
      badgeContent={count || undefined}
      max={99}
      color="primary"
      slotProps={{ badge: { 'aria-hidden': true } }}
      sx={theme => ({
        '& .MuiBadge-badge': {
          border: `2px solid ${theme.vars.palette.background.paper}`
        }
      })}
    >
      <IconAction
        label={count > 0 ? `${label}, ${countLabel}` : label}
        tooltip={label}
        data-testid={testId}
        onClick={onClick}
        sx={theme => {
          const tint = (opacity: number): string => {
            const color = theme.alpha(theme.vars.palette.primary.main, opacity)
            return `linear-gradient(${color}, ${color})`
          }
          return {
            bgcolor: theme.vars.palette.background.paper,
            backgroundImage: tint(0.25),
            color: theme.vars.palette.text.primary,
            boxShadow: 2,
            '&:hover': {
              bgcolor: theme.vars.palette.background.paper,
              backgroundImage: tint(0.32),
              [CANNOT_HOVER]: { backgroundImage: tint(0.25) }
            }
          }
        }}
      >
        {children}
      </IconAction>
    </Badge>
  )
}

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
          sx={{ width: 24, fontSize: 20, fontWeight: 600, lineHeight: '24px' }}
        >
          @
        </Box>
      </FloatingButton>
    </Box>
  )
}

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
        bottom: `calc(${String(STACK_BOTTOM)}px + var(${FLOATING_WINDOWS_GAP}, 0px))`,
        '[data-composer-floats] &': {
          bottom: `calc(${String(STACK_BOTTOM)}px + max(var(${FLOATING_WINDOWS_GAP}, 0px), var(--composer-height, 0px)))`
        },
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
