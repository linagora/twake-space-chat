// The « + » of the composer (first of its row of tools, or, compact, the round
// button left of the field): alone it picks a file of the computer; with
// Drive, a poll, a meeting or a task beside it, it opens the panel of actions
// with search (`PlusPanel`), and shows a cross while it is open.
import { useRef, type ReactElement, type RefObject } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { useAttachLook } from './rowButton'
import { type ComposerLayout } from './types'
import { type PlusMenu } from './usePlusMenu'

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
  closeLabel,
  disabled,
  onAttach,
  plus,
  fileInput: given,
  layout = 'new'
}: {
  /** The input of the files, when the composer opens it from elsewhere (« / »). */
  fileInput?: RefObject<HTMLInputElement | null>
  layout?: ComposerLayout
  attachLabel: string
  /** The name of the button while the panel is open. */
  closeLabel: string
  disabled: boolean
  onAttach?: (file: File) => void
  plus: PlusMenu
}): ReactElement {
  const fileInput = useFileInput(given)
  // With another source, the « + » opens the panel; alone, it picks a file
  const { hasPanel, isOpen } = plus
  const look = useAttachLook(layout)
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
      {onAttach || hasPanel ? (
        <IconAction
          size="small"
          label={isOpen ? closeLabel : attachLabel}
          disabled={disabled}
          data-testid="composer-attach"
          sx={look.sx}
          {...(hasPanel && {
            'aria-haspopup': 'listbox',
            'aria-expanded': isOpen,
            'aria-controls':
              isOpen && plus.rows.length > 0 ? plus.id : undefined
          })}
          onClick={() => {
            if (hasPanel) plus.toggle()
            else fileInput.current?.click()
          }}
        >
          <Icon icon={isOpen ? Cross : look.icon} size={look.iconSize} />
        </IconAction>
      ) : layout === 'compact' ? null : (
        <Box sx={{ width: 8 }} />
      )}
    </>
  )
}
