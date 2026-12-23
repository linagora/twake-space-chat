import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { matchPlaceOf } from '@/domain/conversationView'
import { SearchMatchBar } from '@/ds/SearchMatchBar/SearchMatchBar'

import { useChatApp } from './chatAppContext'
import {
  type RoomSearchMatches,
  setRoomSearchMatches
} from './roomSearchMatches'
import { useI18n } from './useI18n'

export function RoomSearchBand({
  roomId,
  matches,
  focusEventId,
  onClose
}: {
  roomId: string
  matches: RoomSearchMatches | null
  focusEventId: string | null
  onClose: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  if (!matches) return null
  const { messageIds } = matches
  const place = matchPlaceOf(messageIds, focusEventId)
  const positionKey = matches.hasMore
    ? 'chat.searchPositionAtLeast'
    : 'chat.searchPosition'
  const goToMatch = (index: number, direction: 'older' | 'newer'): void => {
    const messageId = messageIds[index]
    if (!messageId) return
    setSearchParams(params => {
      params.set('event', messageId)
      return params
    })
    app.tracking.trackUiAction({
      name: 'search_match_moved',
      roomId,
      direction,
      input: 'pointer'
    })
  }
  return (
    <SearchMatchBar
      query={matches.query}
      position={
        place.index === -1
          ? t(
              matches.hasMore ? 'chat.searchCountAtLeast' : 'chat.searchCount',
              { smart_count: messageIds.length }
            )
          : t(positionKey, {
              index: place.index + 1,
              count: messageIds.length
            })
      }
      olderLabel={t('chat.searchOlder')}
      newerLabel={t('chat.searchNewer')}
      closeLabel={t('chat.searchClose')}
      onOlder={
        place.hasOlder
          ? () => {
              goToMatch(place.index + 1, 'older')
            }
          : null
      }
      onNewer={
        place.hasNewer
          ? () => {
              goToMatch(place.index - 1, 'newer')
            }
          : null
      }
      onClose={() => {
        setRoomSearchMatches(accountKey, roomId, null)
        onClose()
        setSearchParams(params => {
          params.delete('event')
          params.delete('q')
          return params
        })
      }}
    />
  )
}
