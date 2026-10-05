import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useMatch, useNavigate } from 'react-router'

import {
  Avatar,
  Box,
  Button,
  Chip,
  getInitials,
  ListItemButton,
  ListItemText,
  ListSubheader,
  nameToColor,
  SearchBar,
  Typography
} from '@linagora/twake-mui'

import { useSession } from '@/app/session'
import { type RoomListEntry } from '@/application/useCases/fetchRoomList'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

function RoomRow({
  entry,
  isSelected,
  onOpen
}: {
  entry: RoomListEntry
  isSelected: boolean
  onOpen: () => void
}): ReactElement {
  const { name } = entry.room
  const { unreadCount, mentionCount } = entry.unread
  return (
    <ListItemButton
      selected={isSelected}
      onClick={onOpen}
      data-testid="room-row"
      sx={{ gap: 1.5 }}
    >
      <Avatar size="m" color={nameToColor(name)}>
        {getInitials(name, '')}
      </Avatar>
      <ListItemText
        primary={name || entry.room.id}
        slotProps={{
          primary: {
            noWrap: true,
            sx: { fontWeight: unreadCount > 0 ? 700 : 400 }
          }
        }}
      />
      {unreadCount > 0 || mentionCount > 0 ? (
        <Chip
          size="small"
          color={mentionCount > 0 ? 'error' : 'primary'}
          label={mentionCount > 0 ? '@' : unreadCount}
          data-testid="unread-badge"
        />
      ) : null}
    </ListItemButton>
  )
}

export function RoomList(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { signOut } = useSession()
  const navigate = useNavigate()
  const match = useMatch('/rooms/:roomId')
  const selectedId = match?.params.roomId
    ? decodeURIComponent(match.params.roomId)
    : null
  const [filter, setFilter] = useState('')
  const { data: entries = [], isPending } = useQuery(
    roomListQuery(app, accountKey)
  )

  const needle = filter.trim().toLowerCase()
  const visible = entries.filter(entry =>
    entry.room.name.toLowerCase().includes(needle)
  )
  const channels = visible.filter(entry => entry.room.kind !== 'direct')
  const directs = visible.filter(entry => entry.room.kind === 'direct')

  const renderSection = (
    title: string,
    rows: RoomListEntry[]
  ): ReactElement | null =>
    rows.length === 0 ? null : (
      <Box component="section">
        <ListSubheader>{title}</ListSubheader>
        {rows.map(entry => (
          <RoomRow
            key={entry.room.id}
            entry={entry}
            isSelected={entry.room.id === selectedId}
            onOpen={() => {
              void navigate(`/rooms/${encodeURIComponent(entry.room.id)}`)
            }}
          />
        ))}
      </Box>
    )

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box sx={{ p: 2 }}>
        <Typography variant="h6" component="h1" sx={{ mb: 1 }}>
          {t('rooms.title')}
        </Typography>
        <SearchBar
          size="small"
          placeholder={t('rooms.search')}
          value={filter}
          onChange={event => {
            setFilter(event.target.value)
          }}
          onClear={() => {
            setFilter('')
          }}
        />
      </Box>
      <Box sx={{ flex: 1, overflowY: 'auto' }} data-testid="room-list">
        {renderSection(t('rooms.channels'), channels)}
        {renderSection(t('rooms.directs'), directs)}
        {!isPending && visible.length === 0 ? (
          <Typography color="text.secondary" sx={{ p: 2 }}>
            {t('rooms.empty')}
          </Typography>
        ) : null}
      </Box>
      <Box sx={{ p: 1 }}>
        <Button
          fullWidth
          onClick={() => {
            void signOut()
          }}
        >
          {t('rooms.signOut')}
        </Button>
      </Box>
    </Box>
  )
}
