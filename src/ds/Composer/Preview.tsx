// The Markdown preview of the composer (2026-11-25): the eye button and the
// message rendered read-only in place of the field, as the bubble will show it.
import { useState, type ReactElement } from 'react'
import { flushSync } from 'react-dom'

import { Eye, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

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
 * while there is no text to preview.
 * Used by: ComposerBar (right after « Aa »), ClassicToolbar (after the
 * formats, at the end of the bar over the text).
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
          ? rowButtonSx
          : { width: ROW_BUTTON, height: ROW_BUTTON, flex: 'none' }),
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
 * back to editing, except a click that ends a text selection (drag or double
 * click) inside it: that one keeps the preview so the text can be copied.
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
      onClick={event => {
        const selection = document.getSelection()
        const box = event.currentTarget
        const isSelecting =
          selection !== null &&
          !selection.isCollapsed &&
          (box.contains(selection.anchorNode) ||
            box.contains(selection.focusNode))
        if (!isSelecting) onEdit()
      }}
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
