import { SENT_BY_OWNER_KEY } from '@/domain/extensions'

/**
 * What the owner writes as a supervised bot account is marked, so that the
 * bot, its agent and the other clients tell the owner from the agent (D944).
 * The content of a person's account goes through untouched.
 *
 * Used by: MatrixMessageSender, MatrixPolls, MatrixCalls.
 */
export function markedSentByOwner<T extends object>(
  content: T,
  isSupervised: boolean
): T {
  return isSupervised ? { ...content, [SENT_BY_OWNER_KEY]: true } : content
}
