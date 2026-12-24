import { useEffect, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { ListItem, Typography } from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { ShowMore } from './ShowMore'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { chatKeys, TYPING_SETTLE_MS } from './queries'
import { roomLabel } from './rankRooms'
import { roomBadgeKind } from './roomBadgeKind'
import { excerptAround } from './roomRowText'
import { useAllMessagesSearch } from './useAllMessagesSearch'
import { focusRow, useFocusAfterMore } from './useFocusAfterMore'
import { useI18n } from './useI18n'

const searchedWords = (query: string): string =>
  query.trim().length >= 2 ? query : ''

export function useMessageSearchRows(
  filter: string,
  entries: readonly RoomListEntry[],
  inView: readonly RoomListEntry[]
): {
  rows: ReactElement[]
  hasHits: boolean
  isSearching: boolean
  notice: ReactElement | null
} {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const isDense = useDisplayPreferences().density === 'compact'
  const query = filter.trimStart()
  const wanted = searchedWords(query)
  const [term, setTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(wanted)
    }, TYPING_SETTLE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [wanted])
  useEffect(() => {
    void app.rooms.searchAllRooms(term.trim())
  }, [app, term])
  const found = useAllMessagesSearch(
    chatKeys.roomListMessages(accountKey, term),
    term,
    inView.map(entry => entry.room.id),
    // A term still settling is not shown: no request for it either
    term !== '' && term === query,
    wanted
  )
  const entryOf = new Map(entries.map(entry => [entry.room.id, entry]))
  const listed = found.shown.flatMap(message => {
    const entry = entryOf.get(message.roomId)
    return entry ? [{ message, entry }] : []
  })
  const markMore = useFocusAfterMore(listed.length, found.hasMore, index => {
    focusRow('message-row', index)
  })
  const { isSearching } = found
  if (term !== query) {
    return { rows: [], hasHits: false, isSearching, notice: null }
  }

  const rows = listed.map(({ message, entry }) => {
    return (
      <RoomRow
        key={message.messageId}
        data-testid="message-row"
        name={roomLabel(entry)}
        time={new Date(message.sentAt).toLocaleDateString(lang)}
        isDense={isDense}
        previewQuery={term}
        preview={`${message.senderName}: ${excerptAround(message.text, term)}`}
        avatar={
          entry.room.avatarUrl ? (
            <PersonAvatar
              name={roomLabel(entry)}
              mxcUrl={entry.room.avatarUrl}
              size={roomAvatarSize(0, isDense)}
            />
          ) : undefined
        }
        kind={roomBadgeKind(entry.room)}
        unreadCount={0}
        hasMention={false}
        unreadLabel=""
        isSelected={false}
        onOpen={() => {
          app.tracking.trackUiAction({
            name: 'room_list_message_opened',
            input: 'pointer'
          })
          const at = new URLSearchParams({
            event: message.messageId,
            q: term
          })
          void navigate(
            `/rooms/${encodeURIComponent(message.roomId)}?${at.toString()}`
          )
        }}
      />
    )
  })
  const hasHits = rows.length > 0 || found.hasMore
  if (found.hasMore) {
    rows.push(
      <ListItem key="more" disablePadding>
        <ShowMore
          data-testid="messages-more"
          hasFailed={found.hasFailed}
          onClick={() => {
            markMore()
            void found.showMore()
          }}
        />
      </ListItem>
    )
  }
  const partial = found.isIncomplete ? (
    <Typography variant="caption" color="text.secondary" role="status">
      {t('info.searchPartial')}
    </Typography>
  ) : null
  if (partial && hasHits) {
    rows.push(
      <ListItem key="incomplete" data-testid="messages-incomplete">
        {partial}
      </ListItem>
    )
  }
  // With nothing found, no section holds it: a title would head the notice alone
  const notice =
    partial && !hasHits ? (
      <Stack paddingX={2} data-testid="messages-incomplete">
        {partial}
      </Stack>
    ) : null
  return { rows, hasHits, isSearching, notice }
}
