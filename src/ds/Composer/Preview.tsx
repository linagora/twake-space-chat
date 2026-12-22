import { useState, type ReactElement } from 'react'
import { flushSync } from 'react-dom'

import { Eye, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { RichText } from '@/ds/RichText/RichText'
import { typedTextSize, rem } from '@/ds/rem'

import { fieldMaxHeight, fieldPadding, type FieldShape } from './MarkdownField'
import { ROW_ICON, rowButtonSx } from './rowButton'

export function usePreview(focusEnd: () => void): {
  isOn: boolean
  toggle: () => void
  edit: () => void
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

export function PreviewToggle({
  label,
  isOn,
  disabled,
  onToggle
}: {
  label: string
  isOn: boolean
  disabled: boolean
  onToggle: () => void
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
        ...rowButtonSx,
        color: isOn ? 'primary.main' : 'text.secondary'
      }}
    >
      <Icon icon={Eye} size={ROW_ICON} />
    </IconAction>
  )
}

export function ComposerPreview({
  html,
  text,
  shape,
  onEdit
}: {
  html: string | null
  text: string
  shape: FieldShape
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
        maxHeight: fieldMaxHeight(shape),
        typography: 'body1',
        ...typedTextSize(15),
        lineHeight: rem(20),
        ...fieldPadding(shape)
      }}
    >
      <RichText html={html} text={text} />
    </Box>
  )
}
