import { useEffect, useState } from 'react'

import { useChatApp } from './chatAppContext'
import {
  type RoomSearchMatches,
  useRoomSearchMatches
} from './roomSearchMatches'

const HIGHLIGHT_MS = 2000

interface LinkedHighlight {
  searchMatches: RoomSearchMatches | null
  highlightedId: string | null
  onPress: () => void
  clearLink: () => void
}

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

export function useLinkedHighlight(
  roomId: string,
  focusEventId: string | null,
  shown: readonly { id: string }[]
): LinkedHighlight {
  const { accountKey } = useChatApp()
  const [pressedAfterId, setPressedAfterId] = useState<string | null>(null)
  const [linkedId, setLinkedId] = useState<string | null>(null)
  const [linkCount, setLinkCount] = useState(0)
  useEffect(() => {
    if (!focusEventId) return
    setLinkedId(focusEventId)
    setPressedAfterId(null)
    setLinkCount(count => count + 1)
  }, [focusEventId])
  const searchMatches = useRoomSearchMatches(accountKey, roomId)
  const isSearching = searchMatches !== null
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
    onPress: () => {
      if (!isSearching) setPressedAfterId(shownId)
    },
    clearLink: () => {
      setLinkedId(null)
    }
  }
}
