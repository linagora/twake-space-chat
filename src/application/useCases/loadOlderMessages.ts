import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type FetchOlderMessagesError
} from '@/application/ports/ChatRepository'
import { type Result } from '@/domain/result'

export type LoadOlderMessages = (
  roomId: string,
  input: InputMethod
) => Promise<Result<FetchOlderMessagesError>>

/** The user scrolls up (or asks) for the history above the first message. */
export function makeLoadOlderMessages(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): LoadOlderMessages {
  const { chatRepository, analytics } = deps

  return async (roomId, input) => {
    analytics.track({ name: 'older_messages_requested', roomId, input })
    const result = await chatRepository.saveOlderMessages(roomId)
    analytics.track(
      result.ok
        ? { name: 'older_messages_loaded', roomId }
        : { name: 'older_messages_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
