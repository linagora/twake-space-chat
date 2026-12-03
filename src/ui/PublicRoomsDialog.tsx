import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Box, CircularProgress, Typography } from '@linagora/twake-mui'

import { type PublicRoom } from '@/domain/roomManagement'
import { normalizeForSearch } from '@/domain/search'
import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { Spotlight } from '@/ds/Spotlight/Spotlight'
import { Stack } from '@/ds/Stack/Stack'
import { isSubmitEnter } from '@/ds/imeEnter'

import { useChatApp } from './chatAppContext'
import { chatKeys, roomListQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/**
 * The public directory of the homeserver (D42), whole: the spaces,
 * sub-spaces, channels and Broadcasts the user has not joined yet, in the
 * frame of Spotchat. A press joins and opens one; one on approval sends the
 * request.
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
  const listId = useId()
  const [filter, setFilter] = useState('')
  const [active, setActive] = useState(0)
  const { data: rooms, isPending } = useQuery({
    queryKey: chatKeys.allPublicRooms(accountKey),
    queryFn: () => app.rooms.fetchAllPublicRooms()
  })
  const join = useMutation({
    mutationFn: async ({
      room,
      input
    }: {
      room: PublicRoom
      input: 'keyboard' | 'pointer'
    }) => {
      // On approval (knock): a request, and no room to open until it is accepted
      const isOnApproval = room.access === 'approval'
      const result = isOnApproval
        ? await app.pages.followPage(room, input)
        : await app.rooms.joinRoom(room.roomId, input)
      if (!result.ok) throw new Error('join_failed')
      return isOnApproval ? null : room.roomId
    },
    // Toasts, not an alert above the list: the row under the pointer stays
    onError: () => {
      showToast({
        message: t('switcher.joinFailed'),
        isError: true,
        testId: 'public-join-error'
      })
    },
    onSuccess: roomId => {
      if (roomId === null) {
        showToast({
          message: t('switcher.asked'),
          testId: 'public-join-asked'
        })
        return
      }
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
  const current = Math.min(active, joinable.length - 1)
  const optionId = (index: number): string => `${listId}-${String(index)}`
  const open = (room: PublicRoom, input: 'keyboard' | 'pointer'): void => {
    if (!join.isPending) join.mutate({ room, input })
  }

  return (
    <Spotlight
      data-testid="public-rooms-dialog"
      label={t('rooms.browsePublic.title')}
      emoji="🪐"
      placeholder={t('rooms.browsePublic.search')}
      value={filter}
      inputRef={null}
      inputProps={{
        'data-testid': 'public-rooms-search',
        role: 'combobox',
        'aria-expanded': joinable.length > 0,
        'aria-controls': listId,
        'aria-activedescendant':
          joinable.length > 0 ? optionId(current) : undefined
      }}
      hints={[
        { keys: '↑↓', label: t('switcher.move') },
        { keys: '↵', label: t('switcher.open') },
        { keys: 'Esc', label: t('switcher.close') }
      ]}
      onClose={onClose}
      onChange={value => {
        setFilter(value)
        setActive(0)
        join.reset()
      }}
      onKeyDown={event => {
        if (
          (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
          joinable.length > 0
        ) {
          event.preventDefault()
          const step = event.key === 'ArrowDown' ? 1 : -1
          setActive((current + step + joinable.length) % joinable.length)
        }
        const chosen = joinable[current]
        if (isSubmitEnter(event) && chosen) {
          event.preventDefault()
          open(chosen, 'keyboard')
        }
      }}
    >
      {isPending ? (
        <Stack direction="row" justify="center" paddingY={3}>
          <CircularProgress
            size={24}
            aria-label={t('rooms.browsePublic.loading')}
          />
        </Stack>
      ) : joinable.length === 0 ? (
        <Stack paddingX={2.5} paddingY={2}>
          <Typography variant="body2" color="text.secondary" role="status">
            {t('rooms.browsePublic.empty')}
          </Typography>
        </Stack>
      ) : null}
      <Box
        id={listId}
        role="listbox"
        aria-label={t('rooms.browsePublic.title')}
        data-testid="public-rooms"
      >
        {joinable.map((room, index) => {
          const members = t(
            room.access === 'approval' ? 'switcher.ask' : 'switcher.join',
            { smart_count: room.memberCount }
          )
          return (
            <RoomRow
              key={room.roomId}
              data-testid="public-room-row"
              optionId={optionId(index)}
              isSelected={index === current}
              name={room.name}
              query={filter}
              preview={room.topic ? `${members} · ${room.topic}` : members}
              kind={room.kind}
              unreadCount={0}
              hasMention={false}
              unreadLabel=""
              onOpen={() => {
                open(room, 'pointer')
              }}
            />
          )
        })}
      </Box>
    </Spotlight>
  )
}
