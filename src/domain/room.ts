/**
 * Who can post in the room:
 * - `direct`: a conversation between people.
 * - `discussion`: every member can post.
 * - `broadcast`: only privileged members post, the others read.
 */
export type RoomKind = 'direct' | 'discussion' | 'broadcast'

export interface Room {
  id: string
  name: string
  kind: RoomKind
  /**
   * The room contains other rooms. A space is also a channel: its own
   * timeline carries the messages of its Chat tab (DECISION.md, D2).
   */
  isSpace: boolean
  /** The other person of a direct room (`m.direct`); absent for any other. */
  directUserId?: string
  /**
   * The room has an `m.room.name` of its own: the name of a contact does not
   * replace it. Without it, a room is named after its members.
   */
  hasName?: boolean
  /**
   * A voice room (DECISION.md D61): its call is always open, joined and left
   * from its row of the list. Absent from a list kept by an older session.
   */
  isVoice?: boolean
  /**
   * The notes room of the user, alone in it (« My notes (you) »): pinned at the
   * top of the list. Absent from a list kept by an older session.
   */
  isNotes?: boolean
  /**
   * A Broadcast (DECISION.md D90): a page people follow, apart from the
   * discussions, with a public web page when it is open to anyone. Absent
   * from a list kept by an older session.
   */
  isPage?: boolean
  /**
   * A forum room: feedback posts that people vote for and moderators give a
   * status. Absent from a list kept by an older session.
   */
  isForum?: boolean
  /** `mxc://` URI of its picture; absent from a list kept by an older session. */
  avatarUrl?: string | null
  /** Its canonical alias, e.g. `#general:twake.app`; absent when it has none. */
  alias?: string
  /** Its messages are encrypted end to end (`m.room.encryption`). */
  isEncrypted?: boolean
  /** Anyone may read its history, without joining (`world_readable`). */
  isWorldReadable?: boolean
  /** Anyone may join it (`m.room.join_rules` `public`). */
  isOpenToAll?: boolean
  /** The user is its only member: once they leave, no one can join it again. */
  isAlone?: boolean
  /**
   * The assistant of a member was brought in (D132): a mark beside its name.
   * Absent from a list kept by an older session.
   */
  hasAssistant?: boolean
  /** When it was made (its `m.room.create`); absent from an older list. */
  createdAt?: number
  /**
   * Its owner turned the GIFs off (D146): no GIF button, and every GIF
   * received shows as a placeholder. Absent when they are on.
   */
  gifsOff?: boolean
  /**
   * Its members may add channels (D950): `m.space.child` asks no more than
   * `users_default`. Only said of a space; absent when off.
   */
  membersAddChannels?: boolean
  /**
   * Its owner turned the Scribe on (D215): in an encrypted room a draft
   * rewritten by the AI leaves the encryption. Absent when off.
   */
  scribeOn?: boolean
  /**
   * Its owner turned its public web page on (D178): ToM serves the page of a
   * world-readable room only then. Absent when off.
   */
  hasPublicPage?: boolean
  /** The room was upgraded (`m.room.tombstone`): the id of the room that replaces it. */
  replacedBy?: string
  /** A direct room whose other member left: no one to write to. */
  isPeerGone?: boolean
  /** Power level a member needs to post a message. */
  postPowerLevel: number
  parentSpaceIds: readonly string[]
}

// The custom types are declared in the registry; the room module keeps its names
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

/**
 * Its owner turned its GIFs off (D146). Never a direct conversation: it has
 * no switch to turn them back on.
 */
export function hasGifsOff(room: Room): boolean {
  return room.gifsOff === true && room.kind !== 'direct'
}

/**
 * The Scribe sends the draft to the AI of the workplace, outside the
 * encryption (D215): a clear room offers it; an encrypted one only when its
 * owner turned it on, and never a direct one.
 */
export function offersScribe(room: Room): boolean {
  return (
    room.isEncrypted !== true ||
    (room.kind !== 'direct' && room.scribeOn === true)
  )
}

/**
 * What the info of a room is called (D188, issue #1479): the title of the
 * info panel and the « … » item that opens it say the same words. A room not
 * listed yet reads as a group. Used by InfoPanel and RoomHeaderMenu.
 */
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

/**
 * The listener of the suggestions (D74, D102) reads any room that is not
 * encrypted, in a space or not; never a direct conversation.
 */
/**
 * The space a room belongs to, which Twake Space opens on a click on its
 * notification (D114): the room itself for a space, else its first parent.
 */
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

/**
 * The General room of a Twake Space space (D132): ToM-Bridge creates it in
 * the Matrix space as `#twake-space-<space id>-general`. It is the one room
 * Twake Space talks in, its Chat tab; the other rooms of the space are
 * reached from Chat only. Undefined until the bridge made it.
 */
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

/**
 * The chats the user has in common with a person (contact info), the latest
 * first: never a direct one, nor a room of the two of them alone that is
 * empty or named after the person. That one is a conversation with them
 * another client made, or a second one made before m.direct was kept
 * (D291): it would only repeat their name (D357).
 *
 * ponytail: « named after the person » is read from the name shown; a room
 * the user named after them on purpose is left out too
 */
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
          // Shown with a capital either way (D209), named by a contact or not
          entry.room.name.toLocaleLowerCase() ===
            person.name.toLocaleLowerCase())
      )
    })
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}
