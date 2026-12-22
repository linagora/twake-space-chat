import { BOT_ID_PATTERN } from './botCommand'
import { type Room } from './room'

export type FolderChatType = 'direct' | 'group' | 'broadcast' | 'bot'

export const FOLDER_CHAT_TYPES: readonly FolderChatType[] = [
  'direct',
  'group',
  'broadcast',
  'bot'
]

export type BuiltinFolder =
  'unread' | 'broadcasts' | 'directs' | 'spaces' | 'favourites'

export const BUILTIN_FOLDERS: readonly BuiltinFolder[] = [
  'unread',
  'broadcasts',
  'directs',
  'spaces',
  'favourites'
]

export interface Folder {
  name: string
  builtin?: BuiltinFolder
  hidden?: true
  emoji?: string
  color?: string
  include: readonly FolderChatType[]
  exclude: readonly string[]
}

interface Fileable {
  room: Pick<Room, 'id' | 'kind' | 'isSpace' | 'isPage' | 'directUserId'>
  folders?: readonly string[]
}

const isString = (value: unknown): value is string => typeof value === 'string'

const isBuiltin = (value: unknown): value is BuiltinFolder =>
  BUILTIN_FOLDERS.includes(value as BuiltinFolder)

const looks = (emoji: unknown, color: unknown): Partial<Folder> => ({
  ...(isString(emoji) && emoji !== '' ? { emoji } : {}),
  ...(isString(color) && /^#[0-9a-f]{6}$/i.test(color) ? { color } : {})
})

export function readFolders(content: unknown): Folder[] {
  const list: unknown = (content as { folders?: unknown } | null)?.folders
  if (!Array.isArray(list)) return []
  const names = new Set<string>()
  return list.flatMap((item: unknown): Folder[] => {
    if (typeof item !== 'object' || item === null) return []
    const { name, emoji, color, include, exclude, builtin, hidden } =
      item as Record<string, unknown>
    if (isBuiltin(builtin)) {
      if (names.has(builtin)) return []
      names.add(builtin)
      return [
        {
          builtin,
          name: isString(name) ? name.trim() : '',
          ...looks(emoji, color),
          ...(hidden === true ? { hidden } : {}),
          include: [],
          exclude: []
        }
      ]
    }
    if (!isString(name) || name.trim() === '' || names.has(name)) return []
    names.add(name)
    return [
      {
        name,
        ...looks(emoji, color),
        include: Array.isArray(include)
          ? FOLDER_CHAT_TYPES.filter(type => include.includes(type))
          : [],
        exclude: Array.isArray(exclude) ? exclude.filter(isString) : []
      }
    ]
  })
}

export function writeFolders(folders: readonly Folder[]): {
  folders: object[]
} {
  return {
    folders: folders.map(
      ({ name, emoji, color, include, exclude, builtin, hidden }) =>
        builtin
          ? hidden
            ? { builtin, hidden }
            : {
                builtin,
                ...(name ? { name } : {}),
                ...(emoji ? { emoji } : {}),
                ...(color ? { color } : {})
              }
          : {
              name,
              ...(emoji ? { emoji } : {}),
              ...(color ? { color } : {}),
              ...(include.length > 0 ? { include } : {}),
              ...(exclude.length > 0 ? { exclude } : {})
            }
    )
  }
}

export function withHiddenBuiltins(folders: readonly Folder[]): Folder[] {
  const shown = folders.filter(folder => !folder.hidden)
  return [
    ...shown,
    ...BUILTIN_FOLDERS.filter(
      builtin => !shown.some(folder => folder.builtin === builtin)
    ).map(builtin => ({
      builtin,
      name: '',
      hidden: true as const,
      include: [],
      exclude: []
    }))
  ]
}

export function listFolders(
  saved: readonly Folder[],
  entries: readonly Fileable[]
): Folder[] {
  const unknown = BUILTIN_FOLDERS.filter(
    builtin => !saved.some(folder => folder.builtin === builtin)
  ).map(builtin => ({ builtin, name: '', include: [], exclude: [] }))
  const known = new Set(
    saved.filter(folder => !folder.builtin).map(folder => folder.name)
  )
  const tagged = [...new Set(entries.flatMap(entry => entry.folders ?? []))]
    .filter(name => !known.has(name))
    .sort((a, b) => a.localeCompare(b))
  return [
    ...unknown,
    ...saved.filter(folder => !folder.hidden),
    ...tagged.map(name => ({ name, include: [], exclude: [] }))
  ]
}

export function folderChatTypeOf(
  room: Fileable['room']
): FolderChatType | null {
  if (room.isSpace) return null
  if (room.kind === 'direct') {
    return BOT_ID_PATTERN.test(room.directUserId ?? '') ? 'bot' : 'direct'
  }
  if (room.isPage === true || room.kind === 'broadcast') return 'broadcast'
  return 'group'
}

export function isInFolder(entry: Fileable, folder: Folder): boolean {
  if (folder.builtin) return false
  if (entry.room.isSpace || folder.exclude.includes(entry.room.id)) return false
  if (entry.folders?.includes(folder.name)) return true
  const type = folderChatTypeOf(entry.room)
  return type !== null && folder.include.includes(type)
}

export function isRecommendationTaken(
  type: FolderChatType,
  folders: readonly Folder[]
): boolean {
  return folders.some(
    folder => folder.include.length === 1 && folder.include[0] === type
  )
}
