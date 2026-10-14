import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { isAfterDeletion } from '@/domain/deletedChats'
import { sortThreadsByActivity, type ThreadSummary } from '@/domain/thread'

export type FetchChannelThreads = (
  roomId: string
) => Promise<readonly ThreadSummary[]>

/** The threads of a channel, most recently active first. */
export function makeFetchChannelThreads(deps: {
  chatRepository: Pick<ChatRepository, 'fetchRoomThreads'>
  accountPrefs: Pick<AccountPrefs, 'fetchDeletedChats'>
}): FetchChannelThreads {
  const { chatRepository, accountPrefs } = deps

  return async roomId => {
    const [threads, deleted] = await Promise.all([
      chatRepository.fetchRoomThreads(roomId),
      accountPrefs.fetchDeletedChats()
    ])
    // A thread with nothing since the deletion is part of the deleted history
    return sortThreadsByActivity(
      threads.filter(thread =>
        isAfterDeletion(deleted, roomId, thread.lastReply?.sentAt ?? 0)
      )
    )
  }
}
