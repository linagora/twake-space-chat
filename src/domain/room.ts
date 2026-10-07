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
  /**
   * A voice room (DECISION.md D61): its call is always open, joined and left
   * from its row of the list. Absent from a list kept by an older session.
   */
  isVoice?: boolean
  /** Power level a member needs to post a message. */
  postPowerLevel: number
  parentSpaceIds: readonly string[]
}

/** The `type` of the `m.room.create` of a voice room (D61). */
export const VOICE_ROOM_TYPE = 'app.twake.chat.voice_room'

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

/** A space, or a room inside one: what Twake Space shows as a channel. */
export function isChannel(room: Room): boolean {
  return (
    room.kind !== 'direct' && (room.isSpace || room.parentSpaceIds.length > 0)
  )
}

export function canPost(room: Room, userPowerLevel: number): boolean {
  return userPowerLevel >= room.postPowerLevel
}
