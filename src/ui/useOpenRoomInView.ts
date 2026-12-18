import { useEffect, useRef } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Folder } from '@/domain/folders'
import { isInView, type RoomListView } from '@/domain/roomListView'

const rowOf = (roomId: string | undefined): Partial<Element> | undefined =>
  roomId === undefined
    ? undefined
    : [
        ...document.querySelectorAll(
          '[data-testid="room-list"] [data-select-id]'
        )
      ].find(row => row.getAttribute('data-select-id') === roomId)

const showAllIfHidden = (
  checked: { current: string | undefined },
  selectedId: string,
  entries: readonly RoomListEntry[],
  view: RoomListView,
  folders: readonly Folder[],
  showAll: () => void
): boolean => {
  const entry = entries.find(item => item.room.id === selectedId)
  if (!entry || checked.current === selectedId) return false
  checked.current = selectedId
  if (isInView(entry, view, entries, folders)) return false
  showAll()
  return true
}

export function useOpenRoomInView({
  selectedId,
  selectedSpaceId,
  entries,
  view,
  folders,
  showAll
}: {
  selectedId: string | null | undefined
  selectedSpaceId: string | undefined
  entries: readonly RoomListEntry[]
  view: RoomListView
  folders: readonly Folder[]
  showAll: () => void
}): void {
  const checkedView = useRef<string | undefined>(undefined)
  const scrolled = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!selectedId || scrolled.current === selectedId) return
    const row = rowOf(selectedId)
    if (
      !row &&
      showAllIfHidden(checkedView, selectedId, entries, view, folders, showAll)
    )
      return
    const target = row ?? rowOf(selectedSpaceId)
    if (!target) return
    scrolled.current = selectedId
    target.scrollIntoView?.({ block: 'nearest' })
  })
}
