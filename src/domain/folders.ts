import { BOT_ID_PATTERN } from './botCommand'
import { type Room } from './room'

/** The kinds of chats a folder takes in by itself (Telegram « Chat types »). */
export type FolderChatType = 'direct' | 'group' | 'broadcast' | 'bot'

export const FOLDER_CHAT_TYPES: readonly FolderChatType[] = [
  'direct',
  'group',
  'broadcast',
  'bot'
]

/**
 * A folder of the user (D237, D348). Its chats picked one by one are the
 * `u.<name>` tags of the rooms; the rest is in the account data
 * (`app.twake.chat.folders`), in the order of the list: the kinds of chats it
 * takes in, the chats kept out, an emoji and a colour.
 */
export interface Folder {
  name: string
  emoji?: string
  /** A colour of the Drive palette (`COLORS` of twake-mui), `#rrggbb`. */
  color?: string
  include: readonly FolderChatType[]
  /** Room ids kept out, whatever the tags and the kinds say. */
  exclude: readonly string[]
}

/** The part of a room list entry a folder reads. */
interface Fileable {
  room: Pick<Room, 'id' | 'kind' | 'isSpace' | 'isPage' | 'directUserId'>
  folders?: readonly string[]
}

const isString = (value: unknown): value is string => typeof value === 'string'

/** The folders of the account data, whatever a client wrote there. */
export function readFolders(content: unknown): Folder[] {
  const list: unknown = (content as { folders?: unknown } | null)?.folders
  if (!Array.isArray(list)) return []
  const names = new Set<string>()
  return list.flatMap((item: unknown): Folder[] => {
    if (typeof item !== 'object' || item === null) return []
    const { name, emoji, color, include, exclude } = item as Record<
      string,
      unknown
    >
    if (!isString(name) || name.trim() === '' || names.has(name)) return []
    names.add(name)
    return [
      {
        name,
        ...(isString(emoji) && emoji !== '' ? { emoji } : {}),
        ...(isString(color) && /^#[0-9a-f]{6}$/i.test(color) ? { color } : {}),
        include: Array.isArray(include)
          ? FOLDER_CHAT_TYPES.filter(type => include.includes(type))
          : [],
        exclude: Array.isArray(exclude) ? exclude.filter(isString) : []
      }
    ]
  })
}

/** The content written back, without the empty parts. */
export function writeFolders(folders: readonly Folder[]): {
  folders: object[]
} {
  return {
    folders: folders.map(({ name, emoji, color, include, exclude }) => ({
      name,
      ...(emoji ? { emoji } : {}),
      ...(color ? { color } : {}),
      ...(include.length > 0 ? { include } : {}),
      ...(exclude.length > 0 ? { exclude } : {})
    }))
  }
}

/**
 * The folders in their order: those of the account data, then those only
 * the tags know (a folder made before D348, or by another client), by name.
 */
export function listFolders(
  saved: readonly Folder[],
  entries: readonly Fileable[]
): Folder[] {
  const known = new Set(saved.map(folder => folder.name))
  const tagged = [...new Set(entries.flatMap(entry => entry.folders ?? []))]
    .filter(name => !known.has(name))
    .sort((a, b) => a.localeCompare(b))
  return [...saved, ...tagged.map(name => ({ name, include: [], exclude: [] }))]
}

/** The kind of a chat for the folders; a space is in none (D237). */
export function folderChatTypeOf(
  room: Fileable['room']
): FolderChatType | null {
  if (room.isSpace) return null
  if (room.kind === 'direct') {
    return BOT_ID_PATTERN.test(room.directUserId ?? '') ? 'bot' : 'direct'
  }
  // A Broadcast (D90) or a channel where only moderators post (D109)
  if (room.isPage === true || room.kind === 'broadcast') return 'broadcast'
  return 'group'
}

/**
 * Whether the folder holds the chat, evaluated at each read: a new direct
 * chat lands in a folder of direct chats by itself. Kept out wins, then
 * picked one by one (its tag), then its kind.
 */
export function isInFolder(entry: Fileable, folder: Folder): boolean {
  if (entry.room.isSpace || folder.exclude.includes(entry.room.id)) return false
  if (entry.folders?.includes(folder.name)) return true
  const type = folderChatTypeOf(entry.room)
  return type !== null && folder.include.includes(type)
}

/**
 * The « Recommended » list has one folder per kind of chat, offered while no
 * folder takes in exactly that kind.
 */
export function isRecommendationTaken(
  type: FolderChatType,
  folders: readonly Folder[]
): boolean {
  return folders.some(
    folder => folder.include.length === 1 && folder.include[0] === type
  )
}
