import { useEffect, useState } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'
import { FOLDER_VIEW, type RoomListView } from '@/domain/roomListView'

/** Read or written blocked: the choice is then kept for this mount only. */
const read = (key: string): RoomListView => {
  try {
    return (sessionStorage.getItem(key) ?? 'all') as RoomListView
  } catch {
    return 'all'
  }
}
const write = (key: string, view: RoomListView): void => {
  try {
    sessionStorage.setItem(key, view)
  } catch {
    // Not kept
  }
}

/**
 * The chip of the room list, kept in this tab per account: each route draws
 * its own RoomList, which would otherwise go back to « All » at every change
 * of screen. A value that names nothing is turned into « All » by the caller.
 * A folder just created (D326) is chosen, and kept the same way.
 *
 * Used by: RoomList
 */
export function useKeptView(
  accountKey: string,
  folderCreated: string | undefined
): [RoomListView, (view: RoomListView) => void] {
  const key = `${STORAGE_KEYS.roomListView}:${accountKey}`
  const [view, setView] = useState<RoomListView>(() =>
    folderCreated
      ? (`${FOLDER_VIEW}${folderCreated}` as RoomListView)
      : read(key)
  )
  // Kept after render, never during it
  useEffect(() => {
    if (folderCreated) write(key, `${FOLDER_VIEW}${folderCreated}`)
  }, [key, folderCreated])
  return [
    view,
    next => {
      setView(next)
      write(key, next)
    }
  ]
}
