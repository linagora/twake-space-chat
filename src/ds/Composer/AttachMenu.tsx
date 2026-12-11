// The « + » of the composer (first of its row of tools, or, classic, left of
// the field): alone it picks a file of the computer; with
// Drive, a poll, a meeting or a task beside it, it opens a menu of them.
import {
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type RefObject
} from 'react'

import { CalendarApp, Drive, Icon, Laptop } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import {
  MessageToolbarMenu,
  type MessageToolbarMenuItem
} from '@/ds/MessageToolbar/MessageToolbar'

import { AddCircle, Poll, TasksApp } from '../icons'
import { ROW_ICON, rowButtonSx, useRowColor } from './rowButton'
import { type ComposerLayout } from './types'

type Source =
  { label: string; onClick: (event: MouseEvent) => void } | undefined

/** The item of a source that opens a dialog; none without the source. */
function dialogItem(
  source: Source,
  icon: ComponentProps<typeof Icon>['icon'],
  testId: string
): MessageToolbarMenuItem[] {
  if (!source) return []
  return [
    {
      label: source.label,
      icon: <Icon icon={icon} size={16} />,
      'aria-haspopup': 'dialog',
      'data-testid': testId,
      onClick: source.onClick
    }
  ]
}

/** A file of the computer: the browser's picker. */
function computerItem(
  label: string,
  fileInput: RefObject<HTMLInputElement | null>
): MessageToolbarMenuItem {
  return {
    label,
    icon: <Icon icon={Laptop} size={16} />,
    'data-testid': 'composer-computer',
    onClick: () => fileInput.current?.click()
  }
}

/** The files picked, each to `onAttach`. */
function attachEach(
  files: FileList | null,
  onAttach: ((file: File) => void) | undefined
): void {
  for (const file of files ?? []) onAttach?.(file)
}

/** The input of the files: the composer's when it gave one, else its own. */
function useFileInput(
  given: RefObject<HTMLInputElement | null> | undefined
): RefObject<HTMLInputElement | null> {
  const own = useRef<HTMLInputElement>(null)
  return given ?? own
}

export function AttachMenu({
  attachLabel,
  computerLabel,
  disabled,
  onAttach,
  drive,
  poll,
  meeting,
  task,
  fileInput: given,
  layout = 'new'
}: {
  /** The input of the files, when the composer opens it from elsewhere (« / »). */
  fileInput?: RefObject<HTMLInputElement | null>
  layout?: ComposerLayout
  attachLabel: string
  computerLabel?: string
  disabled: boolean
  onAttach?: (file: File) => void
  drive?: Source
  poll?: Source
  meeting?: Source
  task?: Source
}): ReactElement {
  const fileInput = useFileInput(given)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const menuId = useId()
  const dialogItems = [
    ...dialogItem(drive, Drive, 'composer-drive'),
    ...dialogItem(poll, Poll, 'composer-poll'),
    ...dialogItem(meeting, CalendarApp, 'composer-meeting'),
    ...dialogItem(task, TasksApp, 'composer-task')
  ]
  // With another source, the « + » opens a menu; alone, it picks a file
  const hasMenu = dialogItems.length > 0
  const isClassic = layout === 'classic'
  const rowColor = useRowColor()
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        hidden
        // Several images at once make an album (D89)
        multiple
        data-testid="composer-file"
        onChange={event => {
          attachEach(event.target.files, onAttach)
          event.target.value = ''
        }}
      />
      {onAttach || hasMenu ? (
        <IconAction
          size="small"
          label={attachLabel}
          disabled={disabled}
          data-testid="composer-attach"
          sx={isClassic ? undefined : { ...rowButtonSx, color: rowColor }}
          {...(hasMenu && {
            'aria-haspopup': 'menu',
            'aria-expanded': anchor !== null,
            'aria-controls': anchor ? menuId : undefined
          })}
          onClick={event => {
            if (hasMenu) setAnchor(event.currentTarget)
            else fileInput.current?.click()
          }}
        >
          <Icon icon={AddCircle} size={isClassic ? 24 : ROW_ICON} />
        </IconAction>
      ) : (
        <Box sx={{ width: 8 }} />
      )}
      {/* The same menu as the one of a message and of a room row */}
      <MessageToolbarMenu
        id={menuId}
        anchor={anchor}
        align="left"
        onClose={() => {
          setAnchor(null)
        }}
        items={[
          // In the same click: the browser opens its picker
          ...(onAttach
            ? [computerItem(computerLabel ?? attachLabel, fileInput)]
            : []),
          ...dialogItems
        ]}
      />
    </>
  )
}
