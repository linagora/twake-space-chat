// The round Send of the composer and its menu: « Send without sound » (D714)
// and « Schedule message » (#1185).
import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactElement
} from 'react'

import { Icon, Send } from '@linagora/twake-icons'

import {
  MessageToolbarMenu,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'

import { Schedule } from '../icons'
import { RoundButton } from './RoundButton'

/** How long a press must last to count as a long press of Send. */
const LONG_PRESS_MS = 500

/**
 * What opens the menu of Send: a right click, a long press or the menu key
 * (Shift+F10), never a plain click. `open` gets the button. Returns the props
 * of the button, and `swallowClick`, true once for the release of a long
 * press, which must not send.
 *
 * Used by: SendButton.
 */
function useSendMenuTriggers(open: (button: HTMLElement) => void): {
  props: Record<string, unknown>
  swallowClick: () => boolean
} {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const isLongPress = useRef(false)
  const cancel = (): void => {
    clearTimeout(timer.current)
  }
  return {
    swallowClick: () => {
      const wasLongPress = isLongPress.current
      isLongPress.current = false
      return wasLongPress
    },
    props: {
      'aria-haspopup': 'menu',
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        event.preventDefault()
        open(event.currentTarget)
      },
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        const button = event.currentTarget
        isLongPress.current = false
        cancel()
        timer.current = setTimeout(() => {
          isLongPress.current = true
          open(button)
        }, LONG_PRESS_MS)
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (
          event.key === 'ContextMenu' ||
          (event.key === 'F10' && event.shiftKey)
        ) {
          event.preventDefault()
          open(event.currentTarget)
        }
      }
    }
  }
}

/** « Schedule message », the second entry of the menu of Send (#1185). */
export interface ScheduleEntry {
  label: string
  /** Shown disabled with this reason (an encrypted room). */
  disabledReason?: string
  /** Chosen: nothing is sent, the screen asks for the moment. */
  onSelect: () => void
}

/** The entries of the menu of Send the screen offers, in their order. */
function sendMenuItems(
  silentLabel: string | undefined,
  onSendSilently: (() => void) | undefined,
  schedule: ScheduleEntry | undefined
): MessageToolbarMenuItem[] {
  return [
    ...(silentLabel && onSendSilently
      ? [
          {
            label: silentLabel,
            icon: <Icon icon={Send} size={16} />,
            'data-testid': 'composer-send-silently',
            onClick: onSendSilently
          }
        ]
      : []),
    ...(schedule
      ? [
          {
            label: schedule.label,
            icon: <Icon icon={Schedule} size={16} />,
            disabledReason: schedule.disabledReason,
            'aria-haspopup': 'dialog' as const,
            'data-testid': 'composer-schedule',
            onClick: schedule.onSelect
          }
        ]
      : [])
  ]
}

/**
 * The round Send, with its menu: « Send without sound » (D714) then
 * « Schedule message » (#1185), each only when the screen offers it. The menu
 * opens as `useSendMenuTriggers` says, only while there is something to
 * send; with neither entry it is Send alone.
 *
 * Used by: Trailing.
 */
export function SendButton({
  diameter,
  label,
  silentLabel,
  schedule,
  canSend,
  onSend,
  onSendSilently,
  children
}: {
  diameter?: number
  label: string
  silentLabel?: string
  schedule?: ScheduleEntry
  canSend: boolean
  onSend: () => void
  onSendSilently?: () => void
  children: ReactElement
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const items = sendMenuItems(silentLabel, onSendSilently, schedule)
  const isOffered = items.length > 0
  // The text wiped while the menu was open: it goes, and stays closed
  if (!canSend && anchor) setAnchor(null)
  const triggers = useSendMenuTriggers(button => {
    if (isOffered && canSend) setAnchor(button)
  })
  return (
    <>
      <RoundButton
        diameter={diameter}
        label={label}
        disabled={!canSend}
        data-testid="composer-send"
        onClick={() => {
          if (!triggers.swallowClick()) onSend()
        }}
        {...(isOffered ? triggers.props : {})}
      >
        {children}
      </RoundButton>
      {isOffered ? (
        <MessageToolbarMenu
          anchor={anchor}
          placement="above"
          // The menu closes itself before it runs the entry picked
          onClose={() => {
            setAnchor(null)
          }}
          items={items}
        />
      ) : null}
    </>
  )
}
