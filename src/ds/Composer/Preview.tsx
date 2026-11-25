// The Markdown preview of the composer (2026-11-25): the eye button and the
// message rendered read-only in place of the field, as the bubble will show it.
import { useState, type ReactElement } from 'react'
import { flushSync } from 'react-dom'

import { Eye, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { RichText } from '@/ds/RichText/RichText'
import { typedTextSize, rem } from '@/ds/rem'

import { FIELD_MAX_HEIGHT, fieldPadding } from './MarkdownField'
import { ROW_BUTTON, ROW_ICON, rowButtonSx } from './rowButton'

/**
 * Whether the composer shows the preview, and how it goes back to editing.
 *
 * How it works: one `useState`. Going back mounts the field again, then puts
 * the caret at its end: `flushSync` commits the field first, in the event
 * handler itself, so that `focusEnd` finds it (no Effect).
 * Used by: Composer.
 *
 * @param focusEnd - puts the caret at the end of the message
 */
export function usePreview(focusEnd: () => void): {
  isOn: boolean
  toggle: () => void
  /** Back to editing, the caret at the end. */
  edit: () => void
  /** Off without moving the focus: after a send. */
  reset: () => void
} {
  const [isOn, setIsOn] = useState(false)
  const edit = (): void => {
    flushSync(() => {
      setIsOn(false)
    })
    focusEnd()
  }
  return {
    isOn,
    toggle: () => {
      if (isOn) edit()
      else setIsOn(true)
    },
    edit,
    reset: () => {
      setIsOn(false)
    }
  }
}

/**
 * The eye: shows the message rendered, or the raw Markdown again.
 *
 * How it works: a toggle button (`aria-pressed`), primary while on; disabled
 * while there is no text to preview. It is the first child of the row of the
 * text (before the text in the page) but drawn last, at its top right
 * (`order`), so that it takes its own room beside the text: the text never
 * runs under it and the field keeps its height. The preview takes the place
 * of the text in the same row: the eye does not move.
 * Used by: Composer (the row of the text, both layouts).
 */
export function PreviewToggle({
  label,
  isOn,
  disabled,
  onToggle,
  layout = 'new'
}: {
  label: string
  isOn: boolean
  disabled: boolean
  onToggle: () => void
  layout?: 'new' | 'classic'
}): ReactElement {
  const isDense = useDense()
  return (
    <IconAction
      size="small"
      label={label}
      aria-pressed={isOn}
      data-testid="composer-preview-toggle"
      disabled={disabled}
      onClick={onToggle}
      sx={{
        ...(layout === 'new'
          ? {
              ...rowButtonSx,
              // Above Send (Clément, 2026-11-25): the row of the text is 14
              // px in from the edge (8 Compact), the bar of Send 8 (4)
              mr: isDense ? -0.5 : -0.75
            }
          : { width: ROW_BUTTON, height: ROW_BUTTON, flex: 'none' }),
        order: 1,
        alignSelf: 'flex-start',
        color: isOn ? 'primary.main' : 'text.secondary'
      }}
    >
      <Icon icon={Eye} size={ROW_ICON} />
    </IconAction>
  )
}

/**
 * The message as it will be sent, read-only, where the field was: same
 * padding, size and cap, so the composer does not jump. A click on it goes
 * back to editing.
 *
 * Used by: Composer.
 */
export function ComposerPreview({
  html,
  text,
  isCompact,
  onEdit
}: {
  /** The HTML the message will carry; null: a plain text. */
  html: string | null
  text: string
  isCompact: boolean
  onEdit: () => void
}): ReactElement {
  return (
    <Box
      data-testid="composer-preview"
      onClick={onEdit}
      sx={{
        minWidth: 0,
        px: 1,
        overflowY: 'auto',
        overflowWrap: 'anywhere',
        cursor: 'text',
        maxHeight: FIELD_MAX_HEIGHT,
        typography: 'body1',
        ...typedTextSize(15),
        lineHeight: rem(20),
        ...fieldPadding(isCompact)
      }}
    >
      <RichText html={html} text={text} />
    </Box>
  )
}
