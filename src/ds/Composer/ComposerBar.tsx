// The row of tools under the text of the composer, as in Slack (need of
// 2026-11-13): « + », the Scribe, « Aa », the smiley, then at the far right
// the microphone while there is nothing to send, Send once there is. « Aa »
// and the Scribe unfold their tools to their right, one at a time, so the
// row never changes height; a narrow row scrolls sideways.
import { useState, type ReactElement } from 'react'

import { Icon, Send } from '@linagora/twake-icons'
import { Box, Popover, type SxProps, type Theme } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'

import { Arriving } from '../Arriving/Arriving'
import { Mic, Smiley } from '../icons'
import { EASE_OUT, MENU_TIMEOUT, useHasChanged, useUnfold } from '../motion'
import { AttachMenu } from './AttachMenu'
import {
  FormatToolbar,
  type FormattingLabels,
  type ScribeProps
} from './FormatToolbar'
import { RoundButton } from './RoundButton'
import { ScribeBar } from './ScribeBar'
import { ROW_ICON, rowButtonSx } from './rowButton'
import { type Formatting } from './useFormatting'

type AttachProps = Parameters<typeof AttachMenu>[0]

interface EmojiProps {
  buttonLabel: string
  /** The picker, to drop in the popover; `onPick` inserts the emoji, `close` closes it. */
  picker: (onPick: (emoji: string) => void, close: () => void) => ReactElement
}

/**
 * « Aa »: unfolds the formats. It keeps the focus and the selection of the
 * text while it is pressed, so that a format applies to what is selected.
 */
function FormatsToggle({
  label,
  isOpen,
  controls,
  disabled,
  onToggle
}: {
  label: string
  isOpen: boolean
  controls: string
  disabled: boolean
  onToggle: () => void
}): ReactElement {
  return (
    <IconAction
      size="small"
      label={label}
      aria-expanded={isOpen}
      aria-controls={isOpen ? controls : undefined}
      data-testid="composer-formatting-toggle"
      disabled={disabled}
      onMouseDown={event => {
        event.preventDefault()
      }}
      onClick={onToggle}
      sx={{
        ...rowButtonSx,
        color: 'text.secondary',
        ...(isOpen && { backgroundColor: 'action.selected' })
      }}
    >
      <Box
        component="span"
        sx={{ fontSize: 13, fontWeight: 600, letterSpacing: '-0.5px' }}
      >
        Aa
      </Box>
    </IconAction>
  )
}

/** « Aa » and, once unfolded, the toolbar of the formats right of it. */
function FormatsSection({
  labels,
  formats,
  disabled
}: {
  labels: FormattingLabels
  formats: Formatting
  disabled: boolean
}): ReactElement {
  const unfold = useUnfold(formats.tool === 'formats')
  return (
    <>
      <FormatsToggle
        label={labels.label}
        isOpen={formats.tool === 'formats'}
        controls={formats.id}
        disabled={disabled}
        onToggle={formats.toggleFormats}
      />
      {unfold.isMounted ? (
        <FormatToolbar
          unfoldProps={unfold.props}
          labels={labels}
          formatting={formats}
          disabled={disabled}
        />
      ) : null}
    </>
  )
}

/** The smiley and the popover of its picker (emojis and GIFs). */
function EmojiButton({
  emoji,
  disabled,
  onInsert
}: {
  emoji: EmojiProps
  disabled: boolean
  onInsert: (emoji: string) => void
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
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
        sx={{ ...rowButtonSx, color: 'text.secondary' }}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Smiley} size={ROW_ICON} />
      </IconAction>
      <Popover
        anchorEl={anchor}
        open={anchor !== null}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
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

/**
 * The end of the row: the microphone while the composer holds nothing to
 * send, the round blue Send once it does (D181 reversed: no big round button
 * on an empty field). The glyph swaps with barely a motion (D34).
 */
function Trailing({
  voice,
  sendLabel,
  disabled,
  hasContent,
  canSend,
  onSend
}: {
  voice?: {
    label: string
    disabledReason?: string | null
    onClick: () => void
  }
  sendLabel: string
  disabled: boolean
  hasContent: boolean
  canSend: boolean
  onSend: () => void
}): ReactElement | null {
  const showMic = !hasContent && Boolean(voice)
  const hasSwapped = useHasChanged(showMic)
  const swapped = (icon: ReactElement): ReactElement =>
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
  if (showMic && voice)
    return (
      <IconAction
        size="small"
        label={voice.label}
        tooltip={voice.disabledReason ?? undefined}
        disabled={disabled || Boolean(voice.disabledReason)}
        data-testid="composer-voice"
        onClick={voice.onClick}
        sx={{ ...rowButtonSx, color: 'text.secondary' }}
      >
        {swapped(<Icon icon={Mic} size={ROW_ICON} />)}
      </IconAction>
    )
  if (!hasContent) return null
  return (
    <RoundButton
      diameter={28}
      label={sendLabel}
      disabled={!canSend}
      data-testid="composer-send"
      onClick={onSend}
    >
      {swapped(<Icon icon={Send} size={ROW_ICON} />)}
    </RoundButton>
  )
}

/** The frame of the row: tighter in the Compact mode. */
function barSx(isDense: boolean): SxProps<Theme> {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: isDense ? 0 : 0.25,
    px: isDense ? 0.5 : 1,
    pb: isDense ? 0.25 : 0.75,
    pt: isDense ? 0 : 0.25
  }
}

/**
 * The row of tools, in the field under the text. « Aa » and the Scribe open
 * their tools (`formats.tool`) in the row itself.
 *
 * Used by: Composer.
 */
export function ComposerBar({
  attach,
  formatting,
  formats,
  scribe,
  isTextEmpty,
  emoji,
  onEmoji,
  voice,
  send
}: {
  attach: AttachProps
  formatting?: FormattingLabels
  formats: Formatting
  scribe?: ScribeProps
  /** No text to work on: the Scribe waits. */
  isTextEmpty: boolean
  emoji?: EmojiProps
  onEmoji: (emoji: string) => void
  voice?: Parameters<typeof Trailing>[0]['voice']
  send: {
    label: string
    /** Something to send, or a file waiting: Send shows. */
    hasContent: boolean
    canSend: boolean
    onSend: () => void
  }
}): ReactElement {
  const { disabled } = attach
  const isDense = useDense()
  return (
    <Box data-testid="composer-bar" sx={barSx(isDense)}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 'inherit',
          flex: 1,
          minWidth: 0,
          flexWrap: 'nowrap',
          // A narrow row scrolls sideways, never wraps nor grows taller;
          // Send and the microphone stay out of it, always in view
          overflowX: 'auto',
          scrollbarWidth: 'none'
        }}
      >
        <AttachMenu {...attach} />
        {formatting && scribe ? (
          <ScribeBar
            {...scribe}
            isOpen={formats.tool === 'scribe'}
            onToggle={formats.toggleScribe}
            disabled={disabled || isTextEmpty}
            isBusy={formats.isScribeBusy}
            onPick={formats.pickScribe}
          />
        ) : null}
        {formatting ? (
          <FormatsSection
            labels={formatting}
            formats={formats}
            disabled={disabled}
          />
        ) : null}
        {emoji ? (
          <EmojiButton emoji={emoji} disabled={disabled} onInsert={onEmoji} />
        ) : null}
      </Box>
      <Trailing
        voice={voice}
        sendLabel={send.label}
        disabled={disabled}
        hasContent={send.hasContent}
        canSend={send.canSend}
        onSend={send.onSend}
      />
    </Box>
  )
}
