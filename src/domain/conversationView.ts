import {
  assistantConsentStatus,
  peopleOf,
  presentRequest,
  type AssistantConsent
} from './assistantConsent'
import { canPost, type Room } from './room'
import { isRoomOwner, type RoomPermissions } from './roomManagement'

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

export interface WaitingFacts {
  /** A room the user is not in waits for nothing, even the first sync. */
  isOutside: boolean
  isPending: boolean
  /** The room is read (its view is neither undefined nor null). */
  hasRoom: boolean
  /** The room had time to arrive once the first sync was done. */
  isSettled: boolean
  messageCount: number
  isSyncReady: boolean
  isLanding: boolean
}

/** The room has not come yet, or its messages: no empty state meanwhile. */
export function isAwaitingRoom(facts: WaitingFacts): boolean {
  return (
    !facts.isOutside &&
    (facts.isPending || isRoomComing(facts) || areMessagesComing(facts))
  )
}

function isRoomComing(facts: WaitingFacts): boolean {
  return !facts.hasRoom && !facts.isSettled
}

function areMessagesComing(facts: WaitingFacts): boolean {
  return facts.messageCount === 0 && !facts.isSyncReady && !facts.isLanding
}

/**
 * Nothing in the timeline: a file going up, or that failed, is in it, so no
 * card of an empty conversation over it (D513).
 */
export function isEmptyConversation(
  messageCount: number,
  hasOutgoing: boolean
): boolean {
  return messageCount === 0 && !hasOutgoing
}

/**
 * The timeline already shows something, room lines (« X created the
 * conversation », « Y joined ») or the link to the older room: the card of an
 * empty conversation goes in the flow under them, never over them. With
 * nothing in it, the card stays centred over the timeline (D586).
 */
export function isCardInlineIn(
  lineCount: number,
  hasPredecessor: boolean
): boolean {
  return lineCount > 0 || hasPredecessor
}

/**
 * The first name known of the room, from the most precise source to the
 * least: never an empty heading (RGAA 9.1).
 */
export function roomNameOf(
  sources: readonly ({ name?: string } | null | undefined)[]
): string | undefined {
  return sources.map(source => source?.name).find(Boolean)
}

export interface AssistantFacts {
  isEncrypted: boolean
  /** The assistant of the user, null without one. */
  myBotId: string | null
  permissions: RoomPermissions | undefined
  members: readonly { userId: string; isBot: boolean; isInvited: boolean }[]
  consent: AssistantConsent
}

/**
 * What the owner of an encrypted room is offered about their assistant: to
 * ask for it, warned first, or the wait for the others' yes (D128, D132). Only
 * where nothing else reads: in the clear the listener does (D553).
 */
export function assistantOfferIn(
  facts: AssistantFacts
): 'invite' | 'pending' | null {
  const { myBotId, consent } = facts
  if (myBotId === null || !mayBringAssistant(facts, myBotId)) return null
  const { kind } = assistantConsentStatus(
    consent,
    myBotId,
    peopleOf(facts.members, consent)
  )
  if (kind === 'pending') return 'pending'
  return kind === 'accepted' ? null : 'invite'
}

function mayBringAssistant(facts: AssistantFacts, myBotId: string): boolean {
  return (
    facts.isEncrypted &&
    facts.permissions !== undefined &&
    isRoomOwner(facts.permissions) &&
    !facts.members.some(member => member.userId === myBotId)
  )
}

/** An assistant someone brought in reads along: its mark beside the name. */
export function hasAssistantIn(
  room: Pick<Room, 'hasAssistant'> | undefined,
  consent: AssistantConsent,
  members: readonly { userId: string; isInvited: boolean }[]
): boolean {
  return (
    room?.hasAssistant === true ||
    presentRequest(consent, members) !== undefined
  )
}

export interface AddContactFacts {
  isDirect: boolean
  peerId: string | null
  ownUserId: string | null | undefined
  isPeerBlocked: boolean
  isEmbedded: boolean
  isAssistantRoom: boolean
  /** The user is in the room. */
  hasView: boolean
}

/** The « … » item that offers to add the other person of a direct message. */
export function offersAddContact(facts: AddContactFacts): boolean {
  return (
    isAnotherPerson(facts) &&
    !facts.isEmbedded &&
    !facts.isAssistantRoom &&
    facts.hasView
  )
}

function isAnotherPerson(facts: AddContactFacts): boolean {
  return (
    facts.isDirect &&
    facts.peerId !== null &&
    facts.peerId !== facts.ownUserId &&
    !facts.isPeerBlocked
  )
}

/**
 * Where the message a link led to sits among those a search found, newest
 * first: `index` is -1 when it is none of them, and the older one is then the
 * newest found.
 */
export function matchPlaceOf(
  messageIds: readonly string[],
  focusEventId: string | null
): { index: number; hasOlder: boolean; hasNewer: boolean } {
  const index = focusEventId ? messageIds.indexOf(focusEventId) : -1
  return {
    index,
    hasOlder: index < messageIds.length - 1,
    hasNewer: index > 0
  }
}
