import { type ChatRepository } from '@/application/ports/ChatRepository'
import { sortThreadsByActivity, type ThreadSummary } from '@/domain/thread'

export type FetchChannelThreads = (
  roomId: string
) => Promise<readonly ThreadSummary[]>

/** The threads of a channel, most recently active first. */
export function makeFetchChannelThreads(deps: {
  chatRepository: Pick<ChatRepository, 'fetchRoomThreads'>
}): FetchChannelThreads {
  const { chatRepository } = deps

  return async roomId =>
    sortThreadsByActivity(await chatRepository.fetchRoomThreads(roomId))
}
