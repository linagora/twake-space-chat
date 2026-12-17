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

const HINT_MS = 3000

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
  preview?: ReactNode
  isTextEmpty: boolean
  disabled: boolean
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
        borderBottom: 1,
        borderColor: 'divider',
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
  above: ReactNode
  row: ReactNode
  popups: ReactNode
  fields: ReactNode
  tools: ReactNode
  trailing: ReactNode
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
