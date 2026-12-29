import {
  assistantConsentStatus,
  peopleOf,
  presentRequest,
  type AssistantConsent
} from './assistantConsent'
import { canPost, type Room } from './room'
import { isRoomOwner, type RoomPermissions } from './roomManagement'

export function isLandingRoom(
  room: Pick<Room, 'isSpace'> | undefined,
  isEmbedded: boolean
): boolean {
  return room?.isSpace === true && !isEmbedded
}

export interface PostingFacts {
  hasView: boolean
  isLanding: boolean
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
  isPeerBlocked: boolean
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

export function splitsCallChat(facts: {
  isInCall: boolean
  isDirect: boolean
  isVoice: boolean
  mayPost: boolean
}): boolean {
  return facts.isInCall && !facts.isDirect && !facts.isVoice && facts.mayPost
}

export function isEncryptedConversation(
  room: Pick<Room, 'isEncrypted' | 'isSpace'> | undefined
): boolean {
  return room?.isEncrypted === true && !room.isSpace
}

export interface WaitingFacts {
  isOutside: boolean
  isPending: boolean
  hasRoom: boolean
  isSettled: boolean
  messageCount: number
  isSyncReady: boolean
  isLanding: boolean
}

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

export function isEmptyConversation(
  messageCount: number,
  hasOutgoing: boolean
): boolean {
  return messageCount === 0 && !hasOutgoing
}

export function isCardInlineIn(
  lineCount: number,
  hasPredecessor: boolean
): boolean {
  return lineCount > 0 || hasPredecessor
}

export function roomNameOf(
  sources: readonly ({ name?: string } | null | undefined)[],
  idShownAsName?: string
): string | undefined {
  return sources
    .map(source => source?.name)
    .find(name => Boolean(name) && name !== idShownAsName)
}

export interface AssistantFacts {
  isEncrypted: boolean
  myBotId: string | null
  permissions: RoomPermissions | undefined
  members: readonly { userId: string; isBot: boolean; isInvited: boolean }[]
  consent: AssistantConsent
}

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
  hasView: boolean
}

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
