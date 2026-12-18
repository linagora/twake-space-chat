export type RoomKind = 'direct' | 'discussion' | 'broadcast'

export interface Room {
  id: string
  name: string
  kind: RoomKind
  isSpace: boolean
  directUserId?: string
  hasName?: boolean
  isVoice?: boolean
  isNotes?: boolean
  isPage?: boolean
  isForum?: boolean
  avatarUrl?: string | null
  alias?: string
  isEncrypted?: boolean
  isWorldReadable?: boolean
  isOpenToAll?: boolean
  isAlone?: boolean
  hasAssistant?: boolean
  createdAt?: number
  gifsOff?: boolean
  membersAddChannels?: boolean
  scribeOn?: boolean
  hasPublicPage?: boolean
  replacedBy?: string
  isPeerGone?: boolean
  postPowerLevel: number
  parentSpaceIds: readonly string[]
}

export {
  FORUM_ROOM_TYPE,
  GIFS_STATE_TYPE,
  NOTES_ROOM_ACCOUNT_DATA,
  NOTES_ROOM_TYPE,
  PAGE_ROOM_TYPE,
  PUBLIC_PAGE_STATE_TYPE,
  SCRIBE_STATE_TYPE,
  VOICE_ROOM_TYPE
} from './extensions'

export function hasGifsOff(room: Room): boolean {
  return room.gifsOff === true && room.kind !== 'direct'
}

export function offersScribe(room: Room): boolean {
  return (
    room.isEncrypted !== true ||
    (room.kind !== 'direct' && room.scribeOn === true)
  )
}

export function infoKindOf(
  room: Room | undefined,
  isDirect: boolean
): 'contact' | 'space' | 'channel' | 'group' {
  if (isDirect) return 'contact'
  if (!room) return 'group'
  if (room.isSpace) return 'space'
  const isChannel =
    room.parentSpaceIds.length > 0 ||
    room.kind === 'broadcast' ||
    room.isPage === true
  return isChannel ? 'channel' : 'group'
}

export function spaceOfRoom(
  room: Pick<Room, 'id' | 'isSpace' | 'parentSpaceIds'>
): string | undefined {
  return room.isSpace ? room.id : room.parentSpaceIds[0]
}

export function canBeListenedTo(room: Room): boolean {
  return room.kind !== 'direct' && room.isEncrypted !== true
}

export interface RoomKindInputs {
  isDirect: boolean
  postPowerLevel: number
  defaultUserPowerLevel: number
}

export function computeRoomKind(inputs: RoomKindInputs): RoomKind {
  if (inputs.isDirect) return 'direct'
  return inputs.postPowerLevel > inputs.defaultUserPowerLevel
    ? 'broadcast'
    : 'discussion'
}

export function canPost(room: Room, userPowerLevel: number): boolean {
  return userPowerLevel >= room.postPowerLevel
}

export function findSpaceGeneral(
  rooms: readonly Room[],
  spaceId: string
): Room | undefined {
  return rooms.find(
    room =>
      room.parentSpaceIds.includes(spaceId) &&
      /^#twake-space-.+-general:/.test(room.alias ?? '')
  )
}

export function chatsInCommon<
  T extends {
    room: Pick<Room, 'id' | 'name' | 'kind'>
    lastActivityAt: number
    lastMessage: unknown
  }
>(
  entries: readonly T[],
  membersOf: (
    roomId: string
  ) => readonly { userId: string; name: string }[] | undefined,
  userId: string
): T[] {
  return entries
    .filter(entry => {
      if (entry.room.kind === 'direct') return false
      const members = membersOf(entry.room.id) ?? []
      const person = members.find(member => member.userId === userId)
      if (!person) return false
      return !(
        members.length === 2 &&
        (entry.lastMessage === null ||
          entry.room.name.toLocaleLowerCase() ===
            person.name.toLocaleLowerCase())
      )
    })
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
