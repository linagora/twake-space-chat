// The round Send of the composer and its menu: « Send without sound » (D714)
// and « Schedule message » (#1185).
import {
  useEffect,
  useEffectEvent,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement
} from 'react'

import { Icon, Send } from '@linagora/twake-icons'

import {
  MessageToolbarMenu,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'

import { Schedule } from '../icons'
import { watchLongPress } from '../watchLongPress'
import { RoundButton } from './RoundButton'

/**
 * What opens the menu of Send besides a long press: a right click or the menu
 * key (Shift+F10), never a plain click. Both open it at once, nothing moves
 * (D633). `open` gets the button. Returns the props of the button.
 *
 * Used by: SendButton.
 */
function sendMenuTriggers(
  open: (button: HTMLElement) => void
): Record<string, unknown> {
  return {
    'aria-haspopup': 'menu',
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault()
      open(event.currentTarget)
    },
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
  // Opened by a right click or the keyboard: just there, no motion (D633)
  const [isInstant, setIsInstant] = useState(false)
  const [button, setButton] = useState<HTMLElement | null>(null)
  const items = sendMenuItems(silentLabel, onSendSilently, schedule)
  const isOffered = items.length > 0
  // The text wiped while the menu was open: it goes, and stays closed
  if (!canSend && anchor) setAnchor(null)
  const open = (target: HTMLElement, isInstantOpen: boolean): void => {
    if (!isOffered || !canSend) return
    setIsInstant(isInstantOpen)
    setAnchor(target)
  }
  // A long press, as on the rows: it swallows the click that ends it, so it
  // is watched only when Send offers a menu; otherwise that click must send
  const onLongPress = useEffectEvent(() => {
    if (button) open(button, false)
  })
  useEffect(() => {
    if (button && isOffered) return watchLongPress(button, onLongPress)
  }, [button, isOffered])
  return (
    <>
      <RoundButton
        diameter={diameter}
        label={label}
        disabled={!canSend}
        data-testid="composer-send"
        ref={setButton}
        onClick={onSend}
        {...(isOffered
          ? sendMenuTriggers(target => {
              open(target, true)
            })
          : {})}
      >
        {children}
      </RoundButton>
      {isOffered ? (
        <MessageToolbarMenu
          anchor={anchor}
          isInstant={isInstant}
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
