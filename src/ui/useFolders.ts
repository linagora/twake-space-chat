import { useQuery } from '@tanstack/react-query'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { listFolders, type BuiltinFolder, type Folder } from '@/domain/folders'
import { type Result } from '@/domain/result'
import { folderView } from '@/domain/roomListView'

import { useChatApp } from './chatAppContext'
import { foldersQuery, roomListQuery } from './queries'

export const BUILTIN_LABELS: Record<BuiltinFolder, string> = {
  unread: 'rooms.viewUnread',
  broadcasts: 'rooms.viewBroadcasts',
  directs: 'rooms.viewDirects',
  spaces: 'rooms.viewSpaces',
  favourites: 'rooms.viewFavourites'
}

export const folderLabel = (
  folder: Folder,
  t: (key: string) => string
): string =>
  folder.builtin && folder.name === ''
    ? t(BUILTIN_LABELS[folder.builtin])
    : folder.name

export const folderEditPath = (folder: Folder): string =>
  folder.builtin
    ? `/folders/builtin/${folder.builtin}`
    : `/folders/edit/${encodeURIComponent(folder.name)}`

export function useFolders(): {
  folders: Folder[]
  entries: readonly RoomListEntry[]
  isRead: boolean
  save: (next: readonly Folder[]) => Promise<Result<string>>
  remove: (folder: Folder) => Promise<Result<string>>
} {
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const { data: saved = [], isSuccess } = useQuery(
    foldersQuery(app, accountKey)
  )
  const folders = listFolders(saved, entries)
  const save = (next: readonly Folder[]): Promise<Result<string>> =>
    app.rooms.saveFolders(next, 'pointer')
  return {
    folders,
    entries,
    isRead: isSuccess,
    save,
    remove: async removed => {
      const { name } = removed
      const results = await Promise.all([
        ...(removed.builtin ? [] : entries)
          .filter(entry => entry.folders?.includes(name))
          .map(entry =>
            app.rooms.setRoomFolder(entry.room.id, name, false, 'pointer')
          ),
        save(
          folders.filter(folder => folderView(folder) !== folderView(removed))
        )
      ])
      return results.find(result => !result.ok) ?? { ok: true }
    }
  }
}
