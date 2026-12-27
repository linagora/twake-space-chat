import { useQuery, useQueryClient } from '@tanstack/react-query'

import { isTeamsTab } from '@/app/teamsTab'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { listFolders, type BuiltinFolder, type Folder } from '@/domain/folders'
import { type Result } from '@/domain/result'
import { folderView } from '@/domain/roomListView'

import { useChatApp } from './chatAppContext'
import { foldersQuery, roomListQuery } from './queries'
import { showActionFailed } from './toasts'
import { showUndo } from './undoable'
import { useI18n } from './useI18n'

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

const without = (folders: readonly Folder[], removed: Folder): Folder[] =>
  folders.filter(folder => folderView(folder) !== folderView(removed))

export function useFolders(): {
  folders: Folder[]
  entries: readonly RoomListEntry[]
  isRead: boolean
  save: (next: readonly Folder[]) => Promise<Result<string>>
  remove: (folder: Folder) => Promise<Result<string>>
} {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const { data: saved = [], isSuccess } = useQuery(
    foldersQuery(app, accountKey)
  )
  const folders = listFolders(saved, entries)
  const save = (next: readonly Folder[]): Promise<Result<string>> =>
    app.rooms.saveFolders(next, 'pointer')
  const change = async (
    changed: Folder,
    isKept: boolean,
    next: readonly Folder[]
  ): Promise<Result<string>> => {
    const { name } = changed
    const results = await Promise.all([
      ...(changed.builtin ? [] : entries)
        .filter(entry => entry.folders?.includes(name))
        .map(entry =>
          app.rooms.setRoomFolder(entry.room.id, name, isKept, 'pointer')
        ),
      save(next)
    ])
    return results.find(result => !result.ok) ?? { ok: true }
  }
  const restore = async (removed: Folder): Promise<void> => {
    const now = queryClient.getQueryData(foldersQuery(app, accountKey).queryKey)
    const next = without(listFolders(now ?? [], []), removed)
    const place = folders.findIndex(
      folder => folderView(folder) === folderView(removed)
    )
    next.splice(place, 0, removed)
    const result = await change(removed, true, next)
    if (!result.ok) showActionFailed(t, result.error)
  }
  return {
    folders,
    entries,
    isRead: isSuccess,
    save,
    remove: async removed => {
      const result = await change(removed, false, without(folders, removed))
      if (result.ok && isTeamsTab()) {
        showUndo(t, t('folders.deleted'), () => void restore(removed))
      }
      return result
    }
  }
}
