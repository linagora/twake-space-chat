// The « + » of the composer (first of its row of tools): alone it picks a file of the computer; with
// Drive or a poll beside it, it opens a menu of them.
import { useId, useRef, useState, type ReactElement } from 'react'

import { Drive, Icon, Laptop } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { MessageToolbarMenu } from '@/ds/MessageToolbar/MessageToolbar'

import { AddCircle, Poll } from '../icons'
import { ROW_ICON, rowButtonSx } from './rowButton'

export function AttachMenu({
  attachLabel,
  computerLabel,
  disabled,
  onAttach,
  drive,
  poll
}: {
  attachLabel: string
  computerLabel?: string
  disabled: boolean
  onAttach?: (file: File) => void
  drive?: { label: string; onClick: () => void }
  poll?: { label: string; onClick: () => void }
}): ReactElement {
  const fileInput = useRef<HTMLInputElement>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const menuId = useId()
  // With another source, the « + » opens a menu; alone, it picks a file
  const hasMenu = Boolean(drive ?? poll)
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
          for (const file of event.target.files ?? []) onAttach?.(file)
          event.target.value = ''
        }}
      />
      {onAttach || hasMenu ? (
        <IconAction
          size="small"
          label={attachLabel}
          disabled={disabled}
          data-testid="composer-attach"
          sx={{ ...rowButtonSx, color: 'text.secondary' }}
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
          <Icon icon={AddCircle} size={ROW_ICON} />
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
          ...(onAttach
            ? [
                {
                  label: computerLabel ?? attachLabel,
                  icon: <Icon icon={Laptop} size={16} />,
                  'data-testid': 'composer-computer',
                  // In the same click: the browser opens its picker
                  onClick: () => fileInput.current?.click()
                }
              ]
            : []),
          ...(drive
            ? [
                {
                  label: drive.label,
                  icon: <Icon icon={Drive} size={16} />,
                  'aria-haspopup': 'dialog' as const,
                  'data-testid': 'composer-drive',
                  onClick: drive.onClick
                }
              ]
            : []),
          ...(poll
            ? [
                {
                  label: poll.label,
                  icon: <Icon icon={Poll} size={16} />,
                  'aria-haspopup': 'dialog' as const,
                  'data-testid': 'composer-poll',
                  onClick: poll.onClick
                }
              ]
            : [])
        ]}
      />
    </>
  )
}
