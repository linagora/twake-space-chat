// The Compact composer (need of 2026-12-16, designers Bob and Swann): one row,
// « + » and the round Send or microphone button outside a pill field that
// holds the text and, at its right, the Scribe, « Aa » and the smiley. « Aa »
// and the Scribe open their tools as a second row over the pill, one at a time.
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import { EASE_OUT } from '../motion'
import { FormatsToggle } from './ComposerBar'
import { EmojiButton, ScheduledButton, type EmojiProps } from './ComposerTools'
import {
  FormatToolbar,
  type FormattingLabels,
  type ScribeProps
} from './FormatToolbar'
import { ScribeOptions, ScribeToggle } from './ScribeBar'
import { COMPACT_FIELD } from './rowButton'
import { type Formatting } from './useFormatting'

/** How long « Write a message first » stays on screen. */
const HINT_MS = 3000

/**
 * The hint of the Scribe pressed on an empty field: it shows for a few
 * seconds, and not at all once there is text.
 *
 * How it works: a state set by `show`, cleared by a timer (an Effect that
 * synchronises with the clock, cleaned up when the hint goes).
 *
 * Used by: Composer.
 */
export function useScribeHint(isTextEmpty: boolean): {
  isShown: boolean
  show: () => void
} {
  const [isOn, setOn] = useState(false)
  useEffect(() => {
    if (!isOn) return undefined
    const timer = setTimeout(() => {
      setOn(false)
    }, HINT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isOn])
  return {
    isShown: isOn && isTextEmpty,
    show: () => {
      setOn(true)
    }
  }
}

/**
 * The tools at the right of the text, inside the pill: Scribe, « Aa », the
 * smiley, then the scheduled messages. They never move while a row opens.
 * Pressing the Scribe on an empty field tells to write first and opens
 * nothing (no call to the Scribe).
 *
 * Used by: CompactLayout (through Composer).
 */
export function PillTools({
  formatting,
  formats,
  scribe,
  isTextEmpty,
  emoji,
  onEmoji,
  scheduled,
  disabled,
  onEmptyScribe
}: {
  formatting?: FormattingLabels
  formats: Formatting
  scribe?: ScribeProps
  isTextEmpty: boolean
  emoji?: EmojiProps
  onEmoji: (emoji: string) => void
  scheduled?: { label: string; onClick: () => void }
  disabled: boolean
  onEmptyScribe: () => void
}): ReactElement {
  const isScribeOpen = formats.tool === 'scribe'
  return (
    <>
      {formatting && scribe ? (
        <ScribeToggle
          layout="compact"
          label={scribe.label}
          isOpen={isScribeOpen}
          controls={`${formats.id}-scribe`}
          isBusy={formats.isScribeBusy}
          disabled={disabled}
          onToggle={
            isTextEmpty && !isScribeOpen ? onEmptyScribe : formats.toggleScribe
          }
        />
      ) : null}
      {formatting ? (
        <FormatsToggle
          layout="compact"
          label={formatting.label}
          isOpen={formats.tool === 'formats'}
          controls={formats.id}
          disabled={disabled}
          onToggle={formats.toggleFormats}
        />
      ) : null}
      {emoji ? (
        <EmojiButton
          layout="compact"
          emoji={emoji}
          disabled={disabled}
          onInsert={onEmoji}
        />
      ) : null}
      {scheduled ? <ScheduledButton {...scheduled} /> : null}
    </>
  )
}

/**
 * The second row, over the pill: the formats (with the eye of the Markdown
 * preview at their end) or the options of the Scribe, one at a time, and the
 * hint of an empty field.
 *
 * Used by: CompactLayout (through Composer).
 */
export function CompactRow({
  formatting,
  formats,
  scribe,
  preview,
  isTextEmpty,
  disabled,
  hint
}: {
  formatting?: FormattingLabels
  formats: Formatting
  scribe?: ScribeProps
  /** The eye of the Markdown preview; null: none. */
  preview?: ReactNode
  isTextEmpty: boolean
  disabled: boolean
  /** « Write a message first », while it shows. */
  hint?: string
}): ReactElement | null {
  if (formats.tool === null && !hint) return null
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.25,
        px: 1,
        py: 0.5,
        // The thin divider between the actions on top and the input row
        borderBottom: 1,
        borderColor: 'divider',
        // A narrow composer scrolls the row sideways, never taller
        overflowX: 'auto',
        scrollbarWidth: 'none'
      }}
    >
      <OpenTool
        formatting={formatting}
        formats={formats}
        scribe={scribe}
        preview={preview}
        disabled={disabled || (formats.tool === 'scribe' && isTextEmpty)}
      />
      {hint ? <Hint text={hint} /> : null}
    </Box>
  )
}

/**
 * What the second row holds: the formats and the eye of the preview, or the
 * options of the Scribe.
 *
 * Used by: CompactRow.
 */
function OpenTool({
  formatting,
  formats,
  scribe,
  preview,
  disabled
}: {
  formatting?: FormattingLabels
  formats: Formatting
  scribe?: ScribeProps
  preview?: ReactNode
  disabled: boolean
}): ReactElement | null {
  if (formats.tool === 'formats' && formatting)
    return (
      <>
        <FormatToolbar
          labels={formatting}
          formatting={formats}
          disabled={disabled}
        />
        {preview}
      </>
    )
  if (formats.tool === 'scribe' && scribe)
    return (
      <ScribeOptions
        id={`${formats.id}-scribe`}
        options={scribe.options}
        optionsLabel={scribe.optionsLabel}
        labelFor={scribe.labelFor}
        iconFor={scribe.iconFor}
        notice={scribe.notice}
        disabled={disabled}
        isBusy={formats.isScribeBusy}
        onPick={formats.pickScribe}
      />
    )
  return null
}

/** « Write a message first », marked as a status for screen readers. */
function Hint({ text }: { text: string }): ReactElement {
  return (
    <Box
      role="status"
      sx={{ typography: 'caption', color: 'text.secondary', px: 1 }}
    >
      {text}
    </Box>
  )
}

/**
 * The frame of the Compact composer, in the row of the composer: « + » on the
 * left, the field box, and the microphone or Send on the right. The box holds
 * the reply and the files, then the second row (formats or Scribe) over a
 * thin divider, then the input line with its tools.
 *
 * The box is 46 px high with a 100 px radius; it is 24 px as soon as it has
 * more than one row (a line break, a card, a file, a reply, a second row).
 * The text grows to about 180 px, then scrolls (MarkdownField). Everything
 * sits at the bottom of the row, so the buttons stay in place while the
 * field grows. Colours come from the theme (`divider`,
 * `background.paper`).
 *
 * Used by: Composer.
 */
export function CompactLayout({
  attach,
  above,
  row,
  popups,
  fields,
  tools,
  trailing,
  isTall,
  fieldRef
}: {
  attach: ReactNode
  /** The files and the reply, over the pill. */
  above: ReactNode
  /** The second row (formats, Scribe). */
  row: ReactNode
  /** The suggestions and the dialog of the link, anchored to the pill. */
  popups: ReactNode
  /** The text (and its cards). */
  fields: ReactNode
  tools: ReactNode
  trailing: ReactNode
  /** More than one row in the box. */
  isTall: boolean
  fieldRef: (element: HTMLElement | null) => void
}): ReactElement {
  const theme = useTheme()
  return (
    <>
      {attach}
      <Box
        ref={fieldRef}
        data-testid="composer-field"
        sx={{
          position: 'relative',
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          minHeight: COMPACT_FIELD,
          borderWidth: 1,
          borderStyle: 'solid',
          borderColor: theme.vars.palette.divider,
          borderRadius: isTall ? '24px' : '100px',
          // Eases between the pill and the card (the theme cuts it with
          // « reduce motion »)
          transition: `border-radius 150ms ${EASE_OUT}`,
          backgroundColor: 'background.paper'
        }}
      >
        {above}
        {popups}
        {row}
        <Box sx={{ display: 'flex', alignItems: 'flex-end' }}>
          <Box sx={{ flex: 1, minWidth: 0, pl: 2 }}>{fields}</Box>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.25,
              // 7 px: a 32 px tool centred in the 46 px of the pill
              p: '6px 7px 6px 4px',
              flex: 'none'
            }}
          >
            {tools}
          </Box>
        </Box>
      </Box>
      {trailing}
    </>
  )
}
