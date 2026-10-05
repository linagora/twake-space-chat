import { useState, type ReactElement } from 'react'

import { Dots, Icon } from '@linagora/twake-icons'
import { IconButton, Menu, MenuItem } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/useCases/fetchRoomList'
import { isUnread } from '@/domain/readState'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** « Mark as read » or « Mark as unread », from the room list. */
export function RoomRowMenu({ entry }: { entry: RoomListEntry }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const unread = isUnread(entry.unread)
  const label = t('rooms.options', { name: entry.room.name })

  return (
    <>
      <IconButton
        size="small"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-testid="room-row-menu"
        data-open={anchor !== null}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Dots} size={14} />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => {
          setAnchor(null)
        }}
      >
        <MenuItem
          data-testid={unread ? 'mark-read' : 'mark-unread'}
          onClick={() => {
            setAnchor(null)
            void (unread
              ? app.markRoomAsRead(entry.room.id, 'pointer')
              : app.markRoomAsUnread(entry.room.id, 'pointer'))
          }}
        >
          {unread ? t('rooms.markRead') : t('rooms.markUnread')}
        </MenuItem>
      </Menu>
    </>
  )
}
