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

/**
 * The band under the header of a room while a search of it is on: where the
 * shown message sits among those found, the older and newer ones, and the
 * end of the search.
 *
 * How it works: the message shown is the `?event=` of the address, so going
 * to another match only changes that parameter (React Router's
 * `useSearchParams`), and the conversation scrolls to it. Closing forgets the
 * matches (`setRoomSearchMatches`) and takes `event` and `q` out of the
 * address. Renders nothing without a search.
 *
 * Used by: ChatPane (the bars under the header of the room).
 */
export function RoomSearchBand({
  roomId,
  matches,
  focusEventId,
  onClose
}: {
  roomId: string
  /** The messages the search found, newest first; null without a search. */
  matches: RoomSearchMatches | null
  /** The message the address points to (`?event=`). */
  focusEventId: string | null
  /** The search ends: its message no longer holds the conversation. */
  onClose: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  if (!matches) return null
  const { messageIds } = matches
  const place = matchPlaceOf(messageIds, focusEventId)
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
          ? t('chat.searchCount', { smart_count: messageIds.length })
          : t('chat.searchPosition', {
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
