import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type LinkedMessage } from '@/domain/message'

export type FetchLinkedMessage = (
  roomId: string,
  eventId: string
) => Promise<LinkedMessage | null>

export function makeFetchLinkedMessage({
  chatRepository
}: {
  chatRepository: Pick<ChatRepository, 'fetchLinkedMessage'>
}): FetchLinkedMessage {
  return (roomId, eventId) => chatRepository.fetchLinkedMessage(roomId, eventId)
}
