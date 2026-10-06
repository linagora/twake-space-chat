import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  Dialog,
  DialogContent,
  List,
  ListItemButton,
  ListItemText,
  TextField
} from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/useCases/fetchRoomList'
import { isUnread } from '@/domain/readState'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { rankRooms } from './rankRooms'
import { useI18n } from './useI18n'

/** Ctrl+K (⌘K on a Mac) anywhere: type a few letters, Enter opens the room. */
export function QuickSwitcher(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const field = useRef<HTMLInputElement>(null)
  // The letters typed go to the field as soon as it shows
  useEffect(() => {
    if (isOpen) requestAnimationFrame(() => field.current?.focus())
  }, [isOpen])
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))

  useEffect(() => {
    const open = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setQuery('')
        setActive(0)
        setIsOpen(true)
        app.trackUiAction({ name: 'quick_switcher_opened', input: 'keyboard' })
      }
    }
    document.addEventListener('keydown', open)
    return () => {
      document.removeEventListener('keydown', open)
    }
  }, [app])

  if (!isOpen) return null
  const rooms = rankRooms(entries, query)
  const current = Math.min(active, rooms.length - 1)
  const openRoom = (
    entry: RoomListEntry,
    input: 'keyboard' | 'pointer'
  ): void => {
    setIsOpen(false)
    app.trackUiAction({ name: 'quick_switcher_room_opened', input })
    void navigate(`/rooms/${encodeURIComponent(entry.room.id)}`)
  }

  return (
    <Dialog
      open
      size="small"
      aria-label={t('switcher.title')}
      onClose={() => {
        setIsOpen(false)
      }}
    >
      <DialogContent>
        <TextField
          inputRef={field}
          fullWidth
          size="small"
          placeholder={t('switcher.placeholder')}
          value={query}
          slotProps={{
            htmlInput: {
              'aria-label': t('switcher.title'),
              'data-testid': 'switcher-input',
              role: 'combobox',
              'aria-expanded': rooms.length > 0,
              'aria-controls': listId,
              'aria-activedescendant':
                rooms.length > 0 ? `${listId}-${String(current)}` : undefined
            }
          }}
          onChange={event => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const step = event.key === 'ArrowDown' ? 1 : -1
              setActive((current + step + rooms.length) % rooms.length)
            }
            const chosen = rooms[current]
            if (event.key === 'Enter' && chosen) {
              event.preventDefault()
              openRoom(chosen, 'keyboard')
            }
          }}
        />
        <List
          dense
          id={listId}
          role="listbox"
          aria-label={t('switcher.title')}
          data-testid="switcher-rooms"
        >
          {rooms.map((entry, index) => (
            <ListItemButton
              key={entry.room.id}
              component="li"
              id={`${listId}-${String(index)}`}
              role="option"
              aria-selected={index === current}
              tabIndex={-1}
              selected={index === current}
              onClick={() => {
                openRoom(entry, 'pointer')
              }}
            >
              <ListItemText
                primary={entry.room.name || entry.room.id}
                secondary={
                  isUnread(entry.unread)
                    ? t('rooms.unread', {
                        smart_count: entry.unread.unreadCount
                      })
                    : null
                }
              />
            </ListItemButton>
          ))}
        </List>
      </DialogContent>
    </Dialog>
  )
}
