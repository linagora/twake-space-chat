// The tools the two layouts of the composer share: the smiley with its
// picker, and the microphone or Send, drawn small at the end of the row
// (`new`) or as the round button beside the field (`classic`, D181).
import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactElement
} from 'react'

import { Icon, Send } from '@linagora/twake-icons'
import { Popover } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { MessageToolbarMenu } from '@/ds/MessageToolbar/MessageToolbar'

import { Arriving } from '../Arriving/Arriving'
import { Mic, Smiley } from '../icons'
import { EASE_OUT, MENU_TIMEOUT, useHasChanged } from '../motion'
import { RoundButton } from './RoundButton'
import { ROW_BUTTON, ROW_ICON, rowButtonSx } from './rowButton'
import { type ComposerLayout } from './types'

export interface EmojiProps {
  buttonLabel: string
  /** The picker, to drop in the popover; `onPick` inserts the emoji, `close` closes it. */
  picker: (onPick: (emoji: string) => void, close: () => void) => ReactElement
}

/**
 * The smiley and the popover of its picker (emojis and GIFs).
 *
 * Used by: ComposerBar, Composer (classic).
 */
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
  const isClassic = layout === 'classic'
  const side = isClassic ? 'right' : 'left'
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
        sx={isClassic ? undefined : { ...rowButtonSx, color: 'text.secondary' }}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Smiley} size={isClassic ? 24 : ROW_ICON} />
      </IconAction>
      <Popover
        anchorEl={anchor}
        open={anchor !== null}
        anchorOrigin={{ vertical: 'top', horizontal: side }}
        transformOrigin={{ vertical: 'bottom', horizontal: side }}
        onClose={close}
        // Opened tens of times a day: quick in, out at once (D633)
        transitionDuration={MENU_TIMEOUT}
        slotProps={{
          transition: {
            easing: EASE_OUT,
            // The search field has the keyboard as soon as it opens: what is
            // typed at once lands in it. A picker whose chunk comes later
            // focuses it as it mounts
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

/**
 * The round Send, with a menu of one entry, « Send without sound » (#1185),
 * opened as `useSendMenuTriggers` says; only while there is something to
 * send. Without `onSendSilently` it is Send alone.
 *
 * Used by: Trailing.
 */
function SendButton({
  diameter,
  label,
  silentLabel,
  canSend,
  onSend,
  onSendSilently,
  children
}: {
  diameter?: number
  label: string
  silentLabel?: string
  canSend: boolean
  onSend: () => void
  onSendSilently?: () => void
  children: ReactElement
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const isOffered = Boolean(silentLabel && onSendSilently)
  // The text wiped while the menu was open: it goes, and stays closed
  if (!canSend && anchor) setAnchor(null)
  const triggers = useSendMenuTriggers(button => {
    if (isOffered && canSend) setAnchor(button)
  })
  const close = (): void => {
    setAnchor(null)
  }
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
          onClose={close}
          items={[
            {
              label: silentLabel ?? '',
              icon: <Icon icon={Send} size={16} />,
              'data-testid': 'composer-send-silently',
              onClick: () => {
                close()
                onSendSilently?.()
              }
            }
          ]}
        />
      ) : null}
    </>
  )
}

type Voice = NonNullable<Parameters<typeof Trailing>[0]['voice']>

/**
 * The glyph of the end of the row swaps between the microphone and Send with
 * barely a motion (D34): returns how to wrap an icon, once it has swapped.
 */
function useSwap(showMic: boolean): (icon: ReactElement) => ReactElement {
  const hasSwapped = useHasChanged(showMic)
  return icon =>
    hasSwapped ? (
      // A new key at each swap: the glyph plays its small arrival again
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

/** The microphone: a small tool of the row, or the round button (classic). */
function MicButton({
  voice,
  disabled,
  isClassic,
  swapped
}: {
  voice: Voice
  disabled: boolean
  isClassic: boolean
  swapped: (icon: ReactElement) => ReactElement
}): ReactElement {
  const props = {
    label: voice.label,
    tooltip: voice.disabledReason ?? undefined,
    disabled: disabled || Boolean(voice.disabledReason),
    'data-testid': 'composer-voice',
    onClick: voice.onClick
  }
  return isClassic ? (
    <RoundButton {...props}>
      {swapped(<Icon icon={Mic} size={24} />)}
    </RoundButton>
  ) : (
    <IconAction
      size="small"
      {...props}
      sx={{ ...rowButtonSx, color: 'text.secondary' }}
    >
      {swapped(<Icon icon={Mic} size={ROW_ICON} />)}
    </IconAction>
  )
}

/**
 * The end of the row: the microphone while the composer holds nothing to
 * send, the round blue Send once it does (D181 reversed: no big round button
 * on an empty field). `classic`: the big round button beside the field, Send
 * shown disabled while empty (D181).
 *
 * Used by: ComposerBar, Composer (classic).
 */
export function Trailing({
  layout = 'new',
  voice,
  sendLabel,
  sendSilentLabel,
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
  /** The entry of the menu of Send: « Send without sound ». None: no menu. */
  sendSilentLabel?: string
  disabled: boolean
  hasContent: boolean
  canSend: boolean
  onSend: () => void
  onSendSilently?: () => void
}): ReactElement | null {
  const isClassic = layout === 'classic'
  const swapped = useSwap(!hasContent && Boolean(voice))
  if (!hasContent && voice)
    return (
      <MicButton
        voice={voice}
        disabled={disabled}
        isClassic={isClassic}
        swapped={swapped}
      />
    )
  if (!hasContent && !isClassic) return null
  return (
    <SendButton
      diameter={isClassic ? undefined : ROW_BUTTON}
      label={sendLabel}
      silentLabel={sendSilentLabel}
      canSend={canSend}
      onSend={onSend}
      onSendSilently={onSendSilently}
    >
      {/* The Send glyph fills its whole viewBox, the others keep a margin:
          20 / 18 px give it the ink of their 24 / 20 px (measured) */}
      {swapped(<Icon icon={Send} size={isClassic ? 20 : 18} />)}
    </SendButton>
  )
}
