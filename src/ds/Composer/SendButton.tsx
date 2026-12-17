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

export interface ScheduleEntry {
  label: string
  disabledReason?: string
  onSelect: () => void
}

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
  const [isInstant, setIsInstant] = useState(false)
  const [button, setButton] = useState<HTMLElement | null>(null)
  const items = sendMenuItems(silentLabel, onSendSilently, schedule)
  const isOffered = items.length > 0
  if (!canSend && anchor) setAnchor(null)
  const open = (target: HTMLElement, isInstantOpen: boolean): void => {
    if (!isOffered || !canSend) return
    setIsInstant(isInstantOpen)
    setAnchor(target)
  }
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
          onClose={() => {
            setAnchor(null)
          }}
          items={items}
        />
      ) : null}
    </>
  )
}
