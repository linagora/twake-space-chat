/**
 * - `direct`: a conversation between people, outside any space listing.
 * - `discussion`: a room where every member can post. Inside a space it is
 *   a channel in the Slack sense.
 * - `broadcast`: a room where only privileged members post and the others
 *   read. Inside a space it is a broadcast channel.
 * - `space`: a container of rooms.
 */
export type RoomKind = 'direct' | 'discussion' | 'broadcast' | 'space'

export interface Room {
  id: string
  name: string
  kind: RoomKind
  /** Power level a member needs to post a message. */
  postPowerLevel: number
  parentSpaceIds: readonly string[]
}

export interface RoomKindInputs {
  isSpace: boolean
  isDirect: boolean
  postPowerLevel: number
  defaultUserPowerLevel: number
}

export function computeRoomKind(inputs: RoomKindInputs): RoomKind {
  if (inputs.isSpace) return 'space'
  if (inputs.isDirect) return 'direct'
  return inputs.postPowerLevel > inputs.defaultUserPowerLevel
    ? 'broadcast'
    : 'discussion'
}

export function isChannel(room: Room): boolean {
  const isPostable = room.kind === 'discussion' || room.kind === 'broadcast'
  return isPostable && room.parentSpaceIds.length > 0
}

export function canPost(room: Room, userPowerLevel: number): boolean {
  return room.kind !== 'space' && userPowerLevel >= room.postPowerLevel
}
