import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  Typography
} from '@linagora/twake-mui'

import { type PublicRoom } from '@/domain/roomManagement'
import { normalizeForSearch } from '@/domain/search'
import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The public directory of the homeserver (D42), whole: the spaces,
 * sub-spaces, channels and Broadcasts the user has not joined yet (Dxxx).
 * A press joins and opens one; one on approval sends the request.
 */
export function PublicRoomsDialog({
  joinedIds,
  onClose
}: {
  joinedIds: ReadonlySet<string>
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const titleId = useId()
  const [filter, setFilter] = useState('')
  const { data: rooms, isPending } = useQuery({
    queryKey: ['allPublicRooms', accountKey],
    queryFn: () => app.rooms.fetchAllPublicRooms()
  })
  const join = useMutation({
    mutationFn: async (room: PublicRoom) => {
      // On approval (knock): a request, and no room to open until it is accepted
      const isOnApproval = room.access === 'approval'
      const result = isOnApproval
        ? await app.pages.followPage(room, 'pointer')
        : await app.rooms.joinRoom(room.roomId, 'pointer')
      if (!result.ok) throw new Error('join_failed')
      return isOnApproval ? null : room.roomId
    },
    onSuccess: roomId => {
      if (roomId === null) return
      void queryClient.invalidateQueries({
        queryKey: roomListQuery(app, accountKey).queryKey
      })
      onClose()
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  const needle = normalizeForSearch(filter.trim())
  const joinable = (rooms ?? []).filter(
    room =>
      !joinedIds.has(room.roomId) &&
      normalizeForSearch(room.name).includes(needle)
  )
  return (
    <Dialog
      open
      size="medium"
      aria-labelledby={titleId}
      onClose={onClose}
      data-testid="public-rooms-dialog"
    >
      <DialogTitle id={titleId}>{t('rooms.browsePublic.title')}</DialogTitle>
      <DialogContent>
        <SearchField
          size="small"
          placeholder={t('rooms.browsePublic.search')}
          componentsProps={{
            inputBase: { inputProps: { 'data-testid': 'public-rooms-search' } }
          }}
          value={filter}
          onChange={event => {
            setFilter(event.target.value)
          }}
          onClear={() => {
            setFilter('')
          }}
        />
        {join.isError ? (
          <Alert severity="error" role="alert" data-testid="public-join-error">
            {t('switcher.joinFailed')}
          </Alert>
        ) : null}
        {join.isSuccess && join.data === null ? (
          <Alert severity="info" role="status" data-testid="public-join-asked">
            {t('switcher.asked')}
          </Alert>
        ) : null}
        {isPending ? (
          <CircularProgress
            size={24}
            aria-label={t('rooms.browsePublic.loading')}
          />
        ) : joinable.length === 0 ? (
          <Typography variant="body2" color="text.secondary" role="status">
            {t('rooms.browsePublic.empty')}
          </Typography>
        ) : (
          <List dense data-testid="public-rooms">
            {joinable.map(room => {
              const members = t(
                room.access === 'approval' ? 'switcher.ask' : 'switcher.join',
                { smart_count: room.memberCount }
              )
              return (
                <RoomRow
                  key={room.roomId}
                  data-testid="public-room-row"
                  name={room.name}
                  query={filter}
                  preview={room.topic ? `${members} · ${room.topic}` : members}
                  kind={room.kind}
                  unreadCount={0}
                  hasMention={false}
                  unreadLabel=""
                  isSelected={false}
                  onOpen={() => {
                    if (!join.isPending) join.mutate(room)
                  }}
                />
              )
            })}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  )
}
