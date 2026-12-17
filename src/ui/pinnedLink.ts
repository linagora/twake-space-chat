import { messageTarget, type PinnedMessage } from '@/domain/message'

export function pinnedLink(message: PinnedMessage): Record<string, string> {
  return messageTarget(message.id, message.threadId)
}

export function pinsOfThread(
  pins: readonly PinnedMessage[],
  threadId: string
): PinnedMessage[] {
  return pins.filter(pin => pin.threadId === threadId || pin.id === threadId)
}
