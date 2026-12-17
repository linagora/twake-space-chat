import { SENT_BY_OWNER_KEY } from '@/domain/extensions'

export function markedSentByOwner<T extends object>(
  content: T,
  isSupervised: boolean
): T {
  return isSupervised ? { ...content, [SENT_BY_OWNER_KEY]: true } : content
}
