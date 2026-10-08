// The « + » of the composer: alone it picks a file of the computer; with
// Drive or a poll beside it, it opens a menu of them.
import { useId, useRef, useState, type ReactElement } from 'react'

import { Drive, Icon, Laptop } from '@linagora/twake-icons'
import { Box, ListItemIcon, Menu, MenuItem } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { AddCircle, Poll } from '../icons'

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
          <Icon icon={AddCircle} size={24} />
        </IconAction>
      ) : (
        <Box sx={{ width: 8 }} />
      )}
      <Menu
        id={menuId}
        anchorEl={anchor}
        open={anchor !== null}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        // As the rows of the room list: rounded, inset items
        slotProps={{
          paper: { sx: { borderRadius: '16px' } },
          list: {
            sx: {
              p: 1,
              '& .MuiMenuItem-root': {
                borderRadius: '12px',
                minHeight: 44,
                gap: 1.5
              },
              '& .MuiListItemIcon-root': {
                minWidth: 0,
                color: 'text.secondary'
              }
            }
          }
        }}
        onClose={() => {
          setAnchor(null)
        }}
      >
        {onAttach ? (
          <MenuItem
            data-testid="composer-computer"
            onClick={() => {
              setAnchor(null)
              // In the same click: the browser opens its picker
              fileInput.current?.click()
            }}
          >
            <ListItemIcon>
              <Icon icon={Laptop} size={20} />
            </ListItemIcon>
            {computerLabel ?? attachLabel}
          </MenuItem>
        ) : null}
        {drive ? (
          <MenuItem
            aria-haspopup="dialog"
            data-testid="composer-drive"
            onClick={() => {
              setAnchor(null)
              drive.onClick()
            }}
          >
            <ListItemIcon>
              <Icon icon={Drive} size={20} />
            </ListItemIcon>
            {drive.label}
          </MenuItem>
        ) : null}
        {poll ? (
          <MenuItem
            aria-haspopup="dialog"
            data-testid="composer-poll"
            onClick={() => {
              setAnchor(null)
              poll.onClick()
            }}
          >
            <ListItemIcon>
              <Icon icon={Poll} size={20} />
            </ListItemIcon>
            {poll.label}
          </MenuItem>
        ) : null}
      </Menu>
    </>
  )
}
