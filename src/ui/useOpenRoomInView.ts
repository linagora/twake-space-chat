import { useEffect, useRef } from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Folder } from '@/domain/folders'
import { isInView, type RoomListView } from '@/domain/roomListView'

/** The row of a room in the room list, if it is drawn. */
const rowOf = (roomId: string | undefined): Partial<Element> | undefined =>
  roomId === undefined
    ? undefined
    : [
        ...document.querySelectorAll(
          '[data-testid="room-list"] [data-select-id]'
        )
      ].find(row => row.getAttribute('data-select-id') === roomId)

/**
 * Once per navigation, when the room opened has an entry but no row: a chip
 * that hides it gives way to « All ». True when it did.
 */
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

/**
 * Keeps the room opened in view in the room list, once per navigation (the
 * user may then scroll by hand). A chip that hides the room gives way to
 * « All »; the row, or the row of its folded space, is scrolled to as little
 * as possible, as soon as it is drawn (the list loads by pages).
 *
 * Runs after every render until the row is found: it appears later than the
 * route (a page of rooms, a chip changed), and the DOM is read, not state.
 *
 * Used by: RoomList
 */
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
    // The row drawn is the truth: a room drawn whatever the chip (the
    // assistant) keeps the chip. Only when no row is there, once per
    // navigation, a chip that hides the room gives way to « All ».
    const row = rowOf(selectedId)
    if (
      !row &&
      showAllIfHidden(checkedView, selectedId, entries, view, folders, showAll)
    )
      return
    const target = row ?? rowOf(selectedSpaceId)
    if (!target) return
    scrolled.current = selectedId
    // Missing where the browser has no layout (tests)
    target.scrollIntoView?.({ block: 'nearest' })
  })
}
