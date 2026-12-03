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

/** The chip of a folder: a built-in keeps its own (D354). */
export const folderView = (folder: Folder): RoomListView =>
  folder.builtin ?? `${FOLDER_VIEW}${folder.name}`

/** The part of a room list entry the views read. */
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
  /** The folders of the user, with their kinds and exclusions (D348). */
  folders: readonly Folder[] = []
): boolean {
  switch (view) {
    case 'all':
      return true
    // Only what is unread: the open room leaves once read (D666, reverses part of D286)
    case 'unread':
      return isUnread(entry.unread)
    case 'favourites':
      return entry.tag === 'favourite'
    // A space and the rooms inside a space (D187)
    case 'spaces':
      return entry.room.isSpace || parentSpaceOf(entry, all) !== undefined
    case 'directs':
      return entry.room.kind === 'direct'
    // A Broadcast (D90) or a channel where only moderators post (D109)
    case 'broadcasts':
      // (a space's posting level makes it look like one, it is not)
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

/** Rooms of the account not yet in the list: the footer says so, the list is not empty. */
export const hasRoomsLeftToLoad = (
  progress: { shown: number; total: number } | undefined
): boolean => progress !== undefined && progress.shown < progress.total

/** « Nothing here » is final for a search, and when nothing is left to load. */
export const canBeEmpty = (needle: string, hasMoreToLoad: boolean): boolean =>
  needle !== '' || !hasMoreToLoad
