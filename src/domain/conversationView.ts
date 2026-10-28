import { canPost, type Room } from './room'

/**
 * What the conversation pane shows or allows, from facts alone (issue #741):
 * the screen reads the flags, it keeps no rule of its own.
 */

/** A space is no conversation: its channels are (D170). */
export function isLandingRoom(
  room: Pick<Room, 'isSpace'> | undefined,
  isEmbedded: boolean
): boolean {
  return room?.isSpace === true && !isEmbedded
}

export interface PostingFacts {
  /** The user is in the room (D166). */
  hasView: boolean
  isLanding: boolean
  /** An upgraded room is read-only: the new one takes over. */
  replacedBy: string | null
  room: Room | undefined
  ownPowerLevel: number | undefined
}

export function mayPostIn(facts: PostingFacts): boolean {
  const { room, ownPowerLevel } = facts
  return (
    facts.hasView &&
    !facts.isLanding &&
    facts.replacedBy === null &&
    (!room || ownPowerLevel === undefined || canPost(room, ownPowerLevel))
  )
}

/** A chat the user deleted is out of the list: the info still says it. */
export function isDirectRoom(
  room: Pick<Room, 'kind'> | undefined,
  directUserId: string | undefined
): boolean {
  return room ? room.kind === 'direct' : directUserId !== undefined
}

interface Member {
  userId: string
  isInvited?: boolean
}

export interface PeerFacts<M extends Member> {
  isDirect: boolean
  members: readonly M[]
  hasMembers: boolean
  ownUserId: string | null | undefined
  ignoredUsers: readonly string[]
}

export interface PeerState<M> {
  peer: M | undefined
  peerId: string | null
  /** Blocked: the composer gives way to « Unblock user » (D186). */
  isPeerBlocked: boolean
  /** Nobody else in a direct message: the other left (D186). */
  isPeerGone: boolean
}

export function peerStateOf<M extends Member>(
  facts: PeerFacts<M>
): PeerState<M> {
  const { isDirect, members, ownUserId } = facts
  const peer = isDirect
    ? members.find(m => m.userId !== ownUserId && !m.isInvited)
    : undefined
  const peerId = peer?.userId ?? null
  return {
    peer,
    peerId,
    isPeerBlocked: peerId !== null && facts.ignoredUsers.includes(peerId),
    isPeerGone:
      isDirect &&
      facts.hasMembers &&
      members.some(m => m.userId === ownUserId) &&
      !members.some(m => m.userId !== ownUserId)
  }
}

/**
 * In a call of a channel (not direct, not voice, where the user may post),
 * its chat goes to a thread of its own (D105).
 */
export function splitsCallChat(facts: {
  isInCall: boolean
  isDirect: boolean
  isVoice: boolean
  mayPost: boolean
}): boolean {
  return facts.isInCall && !facts.isDirect && !facts.isVoice && facts.mayPost
}

/** An encrypted room, direct or channel; a space is none (D132, D142). */
export function isEncryptedConversation(
  room: Pick<Room, 'isEncrypted' | 'isSpace'> | undefined
): boolean {
  return room?.isEncrypted === true && !room.isSpace
}

/** A direct conversation in the clear asks the other person too (D203). */
export function asksForAssistantConsent(
  room: Pick<Room, 'isEncrypted' | 'isSpace' | 'kind'> | undefined
): boolean {
  return isEncryptedConversation(room) || room?.kind === 'direct'
}
