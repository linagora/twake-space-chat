import { useQuery } from '@tanstack/react-query'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { listFolders, type Folder } from '@/domain/folders'
import { type Result } from '@/domain/result'

import { useChatApp } from './chatAppContext'
import { foldersQuery, roomListQuery } from './queries'

/**
 * The folders of the user in their order (Dxxx): those of the account data,
 * then those only the tags of the rooms know (D237).
 */
export function useFolders(): {
  folders: Folder[]
  entries: readonly RoomListEntry[]
  /** The folders of the account data were read. */
  isRead: boolean
  /** Saves every folder at once, in this order. */
  save: (next: readonly Folder[]) => Promise<Result<string>>
  /** Takes its tag off its rooms (they stay) and drops it from the list. */
  remove: (name: string) => Promise<Result<string>>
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
    remove: async name => {
      const results = await Promise.all([
        ...entries
          .filter(entry => entry.folders?.includes(name))
          .map(entry =>
            app.rooms.setRoomFolder(entry.room.id, name, false, 'pointer')
          ),
        save(folders.filter(folder => folder.name !== name))
      ])
      return results.find(result => !result.ok) ?? { ok: true }
    }
  }
}
