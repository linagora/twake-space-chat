import { useState, type ReactElement } from 'react'

import { Icon, Send } from '@linagora/twake-icons'
import { Popover } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { Arriving } from '../Arriving/Arriving'
import { Mic, MicOutlined, Schedule, Smiley } from '../icons'
import { EASE_OUT, MENU_TIMEOUT, useHasChanged } from '../motion'
import { RoundButton } from './RoundButton'
import { SendButton, type ScheduleEntry } from './SendButton'
import {
  COMPACT_FIELD,
  ROW_BUTTON,
  ROW_ICON,
  rowButtonSx,
  useIsPhone,
  useRowColor
} from './rowButton'
import { type ComposerLayout } from './types'

export interface EmojiProps {
  buttonLabel: string
  picker: (onPick: (emoji: string) => void, close: () => void) => ReactElement
}

export function EmojiButton({
  emoji,
  disabled,
  layout = 'new',
  onInsert
}: {
  layout?: ComposerLayout
  emoji: EmojiProps
  disabled: boolean
  onInsert: (emoji: string) => void
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const rowColor = useRowColor()
  const side = layout === 'compact' ? 'right' : 'left'
  const close = (): void => {
    setAnchor(null)
  }
  return (
    <>
      <IconAction
        size="small"
        label={emoji.buttonLabel}
        aria-haspopup="dialog"
        data-testid="composer-emoji"
        disabled={disabled}
        sx={{ ...rowButtonSx, color: rowColor }}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Smiley} size={ROW_ICON} />
      </IconAction>
      <Popover
        anchorEl={anchor}
        open={anchor !== null}
        anchorOrigin={{ vertical: 'top', horizontal: side }}
        transformOrigin={{ vertical: 'bottom', horizontal: side }}
        onClose={close}
        transitionDuration={MENU_TIMEOUT}
        slotProps={{
          transition: {
            easing: EASE_OUT,
            onEntering: (element: HTMLElement) => {
              element.querySelector('input')?.focus()
            }
          }
        }}
      >
        {emoji.picker(value => {
          close()
          onInsert(value)
        }, close)}
      </Popover>
    </>
  )
}

export function ScheduledButton({
  label,
  onClick
}: {
  label: string
  onClick: () => void
}): ReactElement {
  const rowColor = useRowColor()
  return (
    <IconAction
      size="small"
      label={label}
      data-testid="composer-scheduled"
      sx={{ ...rowButtonSx, color: rowColor }}
      onClick={onClick}
    >
      <Icon icon={Schedule} size={ROW_ICON} />
    </IconAction>
  )
}

type Voice = NonNullable<Parameters<typeof Trailing>[0]['voice']>

function useSwap(showMic: boolean): (icon: ReactElement) => ReactElement {
  const hasSwapped = useHasChanged(showMic)
  return icon =>
    hasSwapped ? (
      <Arriving
        key={showMic ? 'mic' : 'send'}
        isInline
        from="scale(0.8)"
        ms={100}
        data-testid="composer-round-icon"
      >
        {icon}
      </Arriving>
    ) : (
      icon
    )
}

function MicButton({
  voice,
  disabled,
  isCompact,
  swapped
}: {
  voice: Voice
  disabled: boolean
  isCompact: boolean
  swapped: (icon: ReactElement) => ReactElement
}): ReactElement {
  const rowColor = useRowColor()
  const isPhone = useIsPhone()
  const props = {
    label: voice.label,
    tooltip: voice.disabledReason ?? undefined,
    disabled: disabled || Boolean(voice.disabledReason),
    'data-testid': 'composer-voice',
    onClick: voice.onClick
  }
  return isCompact ? (
    <RoundButton diameter={COMPACT_FIELD} {...props}>
      {swapped(<Icon icon={Mic} size={24} />)}
    </RoundButton>
  ) : (
    <IconAction
      size="small"
      {...props}
      sx={{ ...rowButtonSx, color: rowColor }}
    >
      {swapped(<Icon icon={isPhone ? MicOutlined : Mic} size={ROW_ICON} />)}
    </IconAction>
  )
}

export function Trailing({
  layout = 'new',
  voice,
  sendLabel,
  sendSilentLabel,
  schedule,
  disabled,
  hasContent,
  canSend,
  onSend,
  onSendSilently
}: {
  layout?: ComposerLayout
  voice?: {
    label: string
    disabledReason?: string | null
    onClick: () => void
  }
  sendLabel: string
  sendSilentLabel?: string
  schedule?: ScheduleEntry
  disabled: boolean
  hasContent: boolean
  canSend: boolean
  onSend: () => void
  onSendSilently?: () => void
}): ReactElement | null {
  const isCompact = layout === 'compact'
  const swapped = useSwap(!hasContent && Boolean(voice))
  if (!hasContent && voice)
    return (
      <MicButton
        voice={voice}
        disabled={disabled}
        isCompact={isCompact}
        swapped={swapped}
      />
    )
  if (!hasContent && !isCompact) return null
  return (
    <SendButton
      diameter={isCompact ? COMPACT_FIELD : ROW_BUTTON}
      label={sendLabel}
      silentLabel={sendSilentLabel}
      schedule={schedule}
      canSend={canSend}
      onSend={onSend}
      onSendSilently={onSendSilently}
    >
      {swapped(<Icon icon={Send} size={isCompact ? 20 : 18} />)}
    </SendButton>
  )
}
