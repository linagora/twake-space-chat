import { useEffect, useState } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'
import { FOLDER_VIEW, type RoomListView } from '@/domain/roomListView'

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
