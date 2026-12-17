import { isInFolder, type BuiltinFolder, type Folder } from './folders'
import { isUnread, type UnreadCount } from './readState'
import { type Room } from './room'
import { parentSpaceOf } from './spaceTree'

export type RoomListView =
  | 'all'
  | BuiltinFolder
  // A folder of the user: `folder:<name>` (D238)
  | `folder:${string}`

export const FOLDER_VIEW = 'folder:'

export const folderView = (folder: Folder): RoomListView =>
  folder.builtin ?? `${FOLDER_VIEW}${folder.name}`

interface Viewable {
  room: Room
  unread: UnreadCount
  tag?: string | null
  folders?: readonly string[]
}

export function isInView<T extends Viewable>(
  entry: T,
  view: RoomListView,
  all: readonly T[],
  folders: readonly Folder[] = []
): boolean {
  switch (view) {
    case 'all':
      return true
    case 'unread':
      return isUnread(entry.unread)
    case 'favourites':
      return entry.tag === 'favourite'
    case 'spaces':
      return entry.room.isSpace || parentSpaceOf(entry, all) !== undefined
    case 'directs':
      return entry.room.kind === 'direct'
    case 'broadcasts':
      return (
        !entry.room.isSpace &&
        (entry.room.isPage === true || entry.room.kind === 'broadcast')
      )
    default: {
      const name = view.slice(FOLDER_VIEW.length)
      return isInFolder(
        entry,
        folders.find(folder => !folder.builtin && folder.name === name) ?? {
          name,
          include: [],
          exclude: []
        }
      )
    }
  }
}

export const hasRoomsLeftToLoad = (
  progress: { shown: number; total: number } | undefined
): boolean => progress !== undefined && progress.shown < progress.total

export const canBeEmpty = (needle: string, hasMoreToLoad: boolean): boolean =>
  needle !== '' || !hasMoreToLoad
