import { useEffect, useState } from 'react'

import { useChatApp } from './chatAppContext'
import {
  type RoomSearchMatches,
  useRoomSearchMatches
} from './roomSearchMatches'

interface LinkedHighlight {
  searchMatches: RoomSearchMatches | null
  /** The message shown highlighted, null when none is. */
  highlightedId: string | null
  /** A press in the conversation: the highlight goes. */
  onPress: () => void
  /** The search band closed: the link is forgotten. */
  clearLink: () => void
}

/**
 * The message a link or a search result led to, highlighted until the next
 * press in the conversation, and the search of the room.
 *
 * How it works: the link leaves the address once followed (`?event=`), so
 * its id is kept in state until the search band closes; a press notes the id
 * shown then, which turns its highlight off. The search matches come from
 * the store of the room search (`useRoomSearchMatches`, a
 * useSyncExternalStore).
 *
 * Used by: ChatPane (the timeline and the search band).
 */
export function useLinkedHighlight(
  roomId: string,
  focusEventId: string | null
): LinkedHighlight {
  const { accountKey } = useChatApp()
  // The message a link or a search result led to stays highlighted until
  // the next press in the conversation
  const [pressedAfterId, setPressedAfterId] = useState<string | null>(null)
  // The link leaves the address once followed: its message keeps the
  // highlight until the next press (a search clears its own, `q`)
  const [linkedId, setLinkedId] = useState<string | null>(null)
  useEffect(() => {
    if (!focusEventId) return
    setLinkedId(focusEventId)
    setPressedAfterId(null)
  }, [focusEventId])
  // A search of the room: the bar goes from one message found to the next
  const searchMatches = useRoomSearchMatches(accountKey, roomId)
  const shownId = focusEventId ?? (searchMatches ? null : linkedId)
  return {
    searchMatches,
    highlightedId: shownId === pressedAfterId ? null : shownId,
    onPress: () => {
      setPressedAfterId(focusEventId)
    },
    clearLink: () => {
      setLinkedId(null)
    }
  }
}
