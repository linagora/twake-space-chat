import { useState, type ReactElement } from 'react'

import { Dots, Icon } from '@linagora/twake-icons'
import { Alert, Menu, MenuItem, Snackbar } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { isUnread, type RoomTag } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { IconAction } from '@/ds/IconAction/IconAction'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/** Read or unread, favourite, low priority, select: from the room list. */
export function RoomRowMenu({
  entry,
  onSelect
}: {
  entry: RoomListEntry
  /** Turns the selection mode of the list on, with this room ticked. */
  onSelect: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const unread = isUnread(entry.unread)
  const label = t('rooms.options', { name: entry.room.name })
  const tag = entry.tag ?? null
  const run = (action: Promise<Result<string>>): void => {
    setAnchor(null)
    void action.then(result => {
      if (!result.ok) setFailure(result.error)
      return result
    })
  }
  // The other place of the list, or back by kind when the room is there
  const toggleTag = (wanted: RoomTag): void => {
    run(
      app.rooms.setRoomTag(
        entry.room.id,
        tag === wanted ? null : wanted,
        'pointer'
      )
    )
  }

  return (
    <>
      <IconAction
        size="small"
        label={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-testid="room-row-menu"
        data-open={anchor !== null}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={Dots} size={14} />
      </IconAction>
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
            run(
              unread
                ? app.rooms.markRoomAsRead(entry.room.id, 'pointer')
                : app.rooms.markRoomAsUnread(entry.room.id, 'pointer')
            )
          }}
        >
          {unread ? t('rooms.markRead') : t('rooms.markUnread')}
        </MenuItem>
        <MenuItem
          data-testid="toggle-favourite"
          onClick={() => {
            toggleTag('favourite')
          }}
        >
          {tag === 'favourite'
            ? t('rooms.removeFavourite')
            : t('rooms.addFavourite')}
        </MenuItem>
        <MenuItem
          data-testid="toggle-low-priority"
          onClick={() => {
            toggleTag('low_priority')
          }}
        >
          {tag === 'low_priority'
            ? t('rooms.removeLowPriority')
            : t('rooms.addLowPriority')}
        </MenuItem>
        <MenuItem
          data-testid="select-rooms"
          onClick={() => {
            setAnchor(null)
            onSelect()
          }}
        >
          {t('rooms.select')}
        </MenuItem>
      </Menu>
      <Snackbar
        open={failure !== null}
        autoHideDuration={6000}
        onClose={() => {
          setFailure(null)
        }}
      >
        <Alert
          severity="warning"
          onClose={() => {
            setFailure(null)
          }}
        >
          {t('chat.actionFailed', { reason: describeError(t, failure) })}
        </Alert>
      </Snackbar>
    </>
  )
}
