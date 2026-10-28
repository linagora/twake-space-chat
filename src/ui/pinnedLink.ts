import { type PinnedMessage } from '@/domain/message'

/**
 * Where a pinned message shows: in the room, or, a reply in a thread, in
 * the window of its thread (D3), scrolled to it.
 */
export function pinnedLink(message: PinnedMessage): Record<string, string> {
  return message.threadId
    ? { thread: message.threadId, event: message.id }
    : { event: message.id }
}

/** The pins of one thread: its replies, and its root. */
export function pinsOfThread(
  pins: readonly PinnedMessage[],
  threadId: string
): PinnedMessage[] {
  return pins.filter(pin => pin.threadId === threadId || pin.id === threadId)
}
