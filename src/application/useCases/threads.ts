import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type MediaContent,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { normalizeMessageText, type Message } from '@/domain/message'
import { type Result } from '@/domain/result'

export type FetchThreadMessages = (
  roomId: string,
  threadId: string
) => Promise<readonly Message[] | null>

export function makeFetchThreadMessages(deps: {
  chatRepository: ChatRepository
}): FetchThreadMessages {
  return (roomId, threadId) =>
    deps.chatRepository.fetchThreadMessages(roomId, threadId)
}

export type TrackThreadOpened = (roomId: string, input: InputMethod) => void

/** The user opens a thread from its card (DECISION.md D3). */
export function makeTrackThreadOpened(deps: {
  analytics: Analytics
}): TrackThreadOpened {
  return (roomId, input) => {
    deps.analytics.track({ name: 'thread_opened', roomId, input })
  }
}

export type ReplyInThreadError = 'empty_message' | SendMessageError

export type ReplyInThread = (
  roomId: string,
  threadId: string,
  text: string,
  input: InputMethod
) => Promise<Result<ReplyInThreadError>>

export function makeReplyInThread(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): ReplyInThread {
  const { chatRepository, analytics } = deps

  return async (roomId, threadId, text, input) => {
    analytics.track({ name: 'thread_reply_sent', roomId, input })
    const normalized = normalizeMessageText(text)
    const result: Result<ReplyInThreadError> =
      normalized === null
        ? { ok: false, error: 'empty_message' }
        : await chatRepository.saveThreadReply(roomId, threadId, normalized)
    analytics.track(
      result.ok
        ? { name: 'thread_reply_succeeded', roomId }
        : { name: 'thread_reply_failed', roomId, errorCode: result.error }
    )
    return result
  }
}

export type FetchMedia = (
  mxcUrl: string,
  size: number
) => Promise<MediaContent | null>

/** A picture of the server (avatar, thumbnail); not a user action. */
export function makeFetchMedia(deps: {
  chatRepository: ChatRepository
}): FetchMedia {
  return (mxcUrl, size) => deps.chatRepository.fetchMedia(mxcUrl, size)
}
