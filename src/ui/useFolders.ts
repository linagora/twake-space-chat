import { useQuery } from '@tanstack/react-query'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { listFolders, type BuiltinFolder, type Folder } from '@/domain/folders'
import { type Result } from '@/domain/result'
import { folderView } from '@/domain/roomListView'

import { useChatApp } from './chatAppContext'
import { foldersQuery, roomListQuery } from './queries'

/** The name of a built-in folder while the user gave it none (Dxxx). */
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

/** The page that edits a folder; a built-in by its kind, never renamed. */
export const folderEditPath = (folder: Folder): string =>
  folder.builtin
    ? `/folders/builtin/${folder.builtin}`
    : `/folders/edit/${encodeURIComponent(folder.name)}`

/**
 * The folders of the user in their order (D348): those of the account data,
 * then those only the tags of the rooms know (D237).
 */
export function useFolders(): {
  folders: Folder[]
  entries: readonly RoomListEntry[]
  /** The folders of the account data were read. */
  isRead: boolean
  /** Saves every folder at once, in this order. */
  save: (next: readonly Folder[]) => Promise<Result<string>>
  /**
   * Takes its tag off its rooms (they stay) and drops it from the list; a
   * built-in is hidden (Dxxx).
   */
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
