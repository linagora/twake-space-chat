import { useEffect, useState } from 'react'

import { useChatApp } from './chatAppContext'
import {
  type RoomSearchMatches,
  useRoomSearchMatches
} from './roomSearchMatches'

/** How long a message a link led to stays highlighted. */
const HIGHLIGHT_MS = 2000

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
 * Calls `onFade(id)` 2 s after `id` is set; null, a new id or a new link
 * (`linkCount`) cancels and restarts the delay.
 */
function useFadeTimer(
  id: string | null,
  linkCount: number,
  onFade: (id: string) => void
): void {
  useEffect(() => {
    if (!id) return
    const timer = setTimeout(() => {
      onFade(id)
    }, HIGHLIGHT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [id, linkCount, onFade])
}

/**
 * The message a link or a search result led to, highlighted for 2 s (from when it shows) or until the next
 * press in the conversation; a search match stays until the next one, and the search of the room.
 *
 * How it works: the link leaves the address once followed (`?event=`), so
 * its id is kept in state until the search band closes; a press notes the id
 * shown then (from the address or kept), which turns its highlight off; a
 * new link clears that note. The search matches come from
 * the store of the room search (`useRoomSearchMatches`, a
 * useSyncExternalStore).
 *
 * Used by: ChatPane (the timeline and the search band).
 */
export function useLinkedHighlight(
  roomId: string,
  focusEventId: string | null,
  shown: readonly { id: string }[]
): LinkedHighlight {
  const { accountKey } = useChatApp()
  const [pressedAfterId, setPressedAfterId] = useState<string | null>(null)
  // The link leaves the address once followed: its id is kept here
  const [linkedId, setLinkedId] = useState<string | null>(null)
  // Counts the links followed, so that the same one followed again restarts
  // the delay
  const [linkCount, setLinkCount] = useState(0)
  useEffect(() => {
    if (!focusEventId) return
    setLinkedId(focusEventId)
    setPressedAfterId(null)
    setLinkCount(count => count + 1)
  }, [focusEventId])
  // A search of the room: the bar goes from one message found to the next
  const searchMatches = useRoomSearchMatches(accountKey, roomId)
  const isSearching = searchMatches !== null
  // A message far back arrives late: the delay runs from when it shows
  const isLinkedShown =
    linkedId !== null && shown.some(message => message.id === linkedId)
  useFadeTimer(
    isLinkedShown && !isSearching ? linkedId : null,
    linkCount,
    setPressedAfterId
  )
  const shownId = focusEventId ?? (isSearching ? null : linkedId)
  return {
    searchMatches,
    highlightedId: shownId === pressedAfterId ? null : shownId,
    // The message shown then, not the address: once the link has left it,
    // the highlight is the one kept in `linkedId`
    onPress: () => {
      if (!isSearching) setPressedAfterId(shownId)
    },
    clearLink: () => {
      setLinkedId(null)
    }
  }
}
