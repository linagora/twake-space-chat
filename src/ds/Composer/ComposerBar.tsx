// The row of tools under the text of the composer, as in Slack (need of
// 2026-11-13): « + », the Scribe, « Aa », the smiley, then at the far right
// the microphone while there is nothing to send, Send once there is. « Aa »
// and the Scribe unfold their tools to their right, one at a time, so the
// row never changes height; a narrow row scrolls sideways.
import { type ReactElement, type ReactNode } from 'react'

import { Box, type SxProps, type Theme } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'

import { useUnfold } from '../motion'
import { AttachMenu } from './AttachMenu'
import {
  EmojiButton,
  ScheduledButton,
  Trailing,
  type EmojiProps
} from './ComposerTools'
import {
  FormatToolbar,
  type FormattingLabels,
  type ScribeProps
} from './FormatToolbar'
import { ScribeBar } from './ScribeBar'
import { rowButtonSx } from './rowButton'
import { type Formatting } from './useFormatting'

type AttachProps = Parameters<typeof AttachMenu>[0]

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
        sx={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.5px' }}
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
  preview,
  emoji,
  onEmoji,
  voice,
  scheduled,
  send
}: {
  attach: AttachProps
  formatting?: FormattingLabels
  formats: Formatting
  scribe?: ScribeProps
  /** No text to work on: the Scribe waits. */
  isTextEmpty: boolean
  /** The eye of the Markdown preview, right after « Aa »; null: none. */
  preview?: ReactNode
  emoji?: EmojiProps
  onEmoji: (emoji: string) => void
  voice?: Parameters<typeof Trailing>[0]['voice']
  /** Opens the scheduled messages of the room, while there are some. */
  scheduled?: { label: string; onClick: () => void }
  send: {
    label: string
    silentLabel?: string
    schedule?: Parameters<typeof Trailing>[0]['schedule']
    onSendSilently?: () => void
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
        {preview}
        {emoji ? (
          <EmojiButton emoji={emoji} disabled={disabled} onInsert={onEmoji} />
        ) : null}
      </Box>
      {scheduled ? <ScheduledButton {...scheduled} /> : null}
      <Trailing
        voice={voice}
        sendLabel={send.label}
        sendSilentLabel={send.silentLabel}
        schedule={send.schedule}
        onSendSilently={send.onSendSilently}
        disabled={disabled}
        hasContent={send.hasContent}
        canSend={send.canSend}
        onSend={send.onSend}
      />
    </Box>
  )
}
