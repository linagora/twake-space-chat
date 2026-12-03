import { type Room } from './room'

/**
 * Which parts of the conversation pane show, from facts alone (issue #741,
 * D582): the screen renders the kind it is given, it keeps no rule of its
 * own. The flags they start from are in `conversationView.ts`.
 */

/** The card of an empty conversation, or of the user's assistant. */
export type EmptyCard<R> =
  /** An empty broadcast channel invites its followers. */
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
  /** The room is read. */
  hasView: boolean
  /** Nothing in the timeline, not even a file going up (D513). */
  isEmpty: boolean
  room: R | undefined
  isEmbedded: boolean
  /** The direct room of the user's own assistant. */
  isAssistantRoom: boolean
  isPeerBlocked: boolean
  mayPost: boolean
}

/** The card the conversation shows, or none: never while it loads. */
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

/** No card on a space, nor while the room or its messages are coming. */
function isShownYet<R>(facts: EmptyCardFacts<R>): boolean {
  return !facts.isLanding && !facts.isWaiting && facts.hasView
}

function emptyOf<R>(facts: EmptyCardFacts<R>): EmptyCard<R> {
  if (facts.isEmbedded) return { kind: 'embedded' }
  if (facts.isPeerBlocked) return { kind: 'blocked' }
  return { kind: facts.mayPost ? 'congrats' : 'read-only' }
}

/** What takes the place of the composer, under the conversation. */
export type Footer =
  /** Nobody else in a direct message: the other left (D186). */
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
  /** The room is read. */
  hasView: boolean
  /** The room is not there: gone, or the user is not in it (D166). */
  isAbsent: boolean
  /** The room had time to arrive once the first sync was done. */
  isSettled: boolean
  /** A room the user is not in, its preview read. */
  isOutside: boolean
  isLanding: boolean
  isPeerGone: boolean
  isPeerBlocked: boolean
  peerId: string | null
  mayPost: boolean
  isRecording: boolean
  replacedBy: string | null
}

/** The bar under the conversation, the most constraining first. */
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
    // Same moment as `isUnavailable` of the head: the wait, then nothing (D166)
    return facts.isSettled || facts.isOutside ? null : { kind: 'waiting' }
  }
  return { kind: 'cannot-post' }
}

/** What shows at the top of the timeline, above the messages. */
export interface TimelineHead {
  /** More history to load above the first message. */
  hasOlder: boolean
  /** A chat that came back after Delete chat (D186): since when. */
  deletedBefore: number | null
  /** An upgraded room: its history goes on in this older one (#462). */
  predecessor: string | null
  /** A room that is gone, or one the user is not in. */
  isUnavailable: boolean
  /** The wait, or the wait gone on too long. */
  loading: 'skeleton' | 'failed' | null
}

export interface TimelineHeadFacts {
  isLanding: boolean
  /** The history of the room as read, null until it is. */
  history: {
    hasOlderMessages: boolean
    deletedBefore?: number
    messageCount: number
  } | null
  predecessor: string | null
  /** The room is not there: gone, or the user is not in it. */
  isAbsent: boolean
  /** The room had time to arrive once the first sync was done. */
  isSettled: boolean
  /** A room the user is not in, its preview read. */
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

/** A space shows its landing, none of the history of a room (D170). */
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

/**
 * The head over the window of the timeline (`timelineWindowOf`): messages
 * held above the first one shown are older history too, and the link to the
 * room this one replaced waits until they show.
 */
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

/**
 * What the timeline lists: of the messages of a space, its landing keeps the
 * calls, whose thread is read from there, and none of its lines (D170, D172).
 */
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
