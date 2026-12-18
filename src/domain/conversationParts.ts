import { type Room } from './room'

export type EmptyCard<R> =
  | { kind: 'broadcast'; room: R; isEmbedded: boolean }
  /** The assistant of the user keeps its card at the top (D153). */
  | { kind: 'assistant' }
  /** Inside Twake Space: a plain empty state. */
  | { kind: 'embedded' }
  /** Their messages are hidden, not a new chat (#461). */
  | { kind: 'blocked' }
  /** Nothing to invite a reader to write. */
  | { kind: 'read-only' }
  /** What the new conversation offers, as the Figma card. */
  | { kind: 'congrats' }

export interface EmptyCardFacts<R> {
  isLanding: boolean
  isWaiting: boolean
  hasView: boolean
  isEmpty: boolean
  room: R | undefined
  isEmbedded: boolean
  isAssistantRoom: boolean
  isPeerBlocked: boolean
  mayPost: boolean
}

export function emptyCardOf<R extends Pick<Room, 'kind'>>(
  facts: EmptyCardFacts<R>
): EmptyCard<R> | null {
  if (!isShownYet(facts)) return null
  const { room, isEmbedded } = facts
  if (facts.isEmpty && room?.kind === 'broadcast') {
    return { kind: 'broadcast', room, isEmbedded }
  }
  if (!isEmbedded && facts.isAssistantRoom) return { kind: 'assistant' }
  return facts.isEmpty ? emptyOf(facts) : null
}

function isShownYet<R>(facts: EmptyCardFacts<R>): boolean {
  return !facts.isLanding && !facts.isWaiting && facts.hasView
}

function emptyOf<R>(facts: EmptyCardFacts<R>): EmptyCard<R> {
  if (facts.isEmbedded) return { kind: 'embedded' }
  if (facts.isPeerBlocked) return { kind: 'blocked' }
  return { kind: facts.mayPost ? 'congrats' : 'read-only' }
}

export type Footer =
  | { kind: 'gone' }
  /** A blocked person: « Unblock user » (D186). */
  | { kind: 'blocked'; userId: string }
  /** A voice message being recorded. */
  | { kind: 'recorder' }
  | { kind: 'composer' }
  /** An upgraded room is read-only: the new one takes over. */
  | { kind: 'replaced'; replacedBy: string }
  /** The composer stays, disabled, its hint saying why. */
  | { kind: 'cannot-post' }
  /**
   * The room is not there yet (the head shows its skeleton): the composer
   * keeps its place, disabled, so that nothing jumps when the room comes.
   */
  | { kind: 'waiting' }

export interface FooterFacts {
  hasView: boolean
  isAbsent: boolean
  isSettled: boolean
  isOutside: boolean
  isLanding: boolean
  isPeerGone: boolean
  isPeerBlocked: boolean
  peerId: string | null
  mayPost: boolean
  isRecording: boolean
  replacedBy: string | null
}

export function footerOf(facts: FooterFacts): Footer | null {
  const { peerId } = facts
  if (facts.hasView && facts.isPeerGone) return { kind: 'gone' }
  if (facts.hasView && facts.isPeerBlocked && peerId !== null) {
    return { kind: 'blocked', userId: peerId }
  }
  if (facts.mayPost)
    return { kind: facts.isRecording ? 'recorder' : 'composer' }
  return closedFooterOf(facts)
}

function closedFooterOf(facts: FooterFacts): Footer | null {
  const { replacedBy } = facts
  if (replacedBy) return { kind: 'replaced', replacedBy }
  if (facts.isLanding) return null
  if (facts.isAbsent) {
    return facts.isSettled || facts.isOutside ? null : { kind: 'waiting' }
  }
  return { kind: 'cannot-post' }
}

export interface TimelineHead {
  hasOlder: boolean
  deletedBefore: number | null
  predecessor: string | null
  isUnavailable: boolean
  loading: 'skeleton' | 'failed' | null
}

export interface TimelineHeadFacts {
  isLanding: boolean
  history: {
    hasOlderMessages: boolean
    deletedBefore?: number
    messageCount: number
  } | null
  predecessor: string | null
  isAbsent: boolean
  isSettled: boolean
  isOutside: boolean
  isWaiting: boolean
  hasTimedOut: boolean
}

export function timelineHeadOf(facts: TimelineHeadFacts): TimelineHead {
  return {
    ...historyHeadOf(facts),
    isUnavailable: facts.isAbsent && (facts.isSettled || facts.isOutside),
    loading: loadingOf(facts)
  }
}

function historyHeadOf(
  facts: TimelineHeadFacts
): Pick<TimelineHead, 'hasOlder' | 'deletedBefore' | 'predecessor'> {
  const { history } = facts
  if (facts.isLanding || history === null) {
    return { hasOlder: false, deletedBefore: null, predecessor: null }
  }
  return {
    hasOlder: history.hasOlderMessages,
    deletedBefore:
      history.messageCount > 0 ? (history.deletedBefore ?? null) : null,
    predecessor: history.hasOlderMessages ? null : facts.predecessor
  }
}

export function headOverWindow(
  head: TimelineHead,
  hiddenAbove: number
): TimelineHead {
  if (hiddenAbove === 0) return head
  return { ...head, hasOlder: true, predecessor: null }
}

function loadingOf(facts: TimelineHeadFacts): TimelineHead['loading'] {
  if (!facts.isWaiting) return null
  return facts.hasTimedOut ? 'failed' : 'skeleton'
}

export function shownTimelineOf<M extends { isCallThreadRoot?: true }, L>(
  messages: readonly M[],
  lines: readonly L[] | undefined,
  isLanding: boolean
): { messages: readonly M[]; lines: readonly L[] | undefined } {
  if (!isLanding) return { messages, lines }
  return {
    messages: messages.filter(message => message.isCallThreadRoot),
    lines: []
  }
}
