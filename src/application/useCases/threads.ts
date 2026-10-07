import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type LinkPreview,
  type MediaContent,
  type SaveRedactionError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { prepareCommandText, type BotCommand } from '@/domain/botCommand'
import { keepPresentMentions, type Mention } from '@/domain/mention'
import { normalizeMessageText, type Message } from '@/domain/message'
import { type Result } from '@/domain/result'
import { type ThreadResolution } from '@/domain/thread'
import { type ThreadFollow, type ThreadPref } from '@/domain/threadFollow'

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

export type FetchThreadResolution = (
  roomId: string,
  threadId: string
) => Promise<ThreadResolution>

export function makeFetchThreadResolution(deps: {
  chatRepository: ChatRepository
}): FetchThreadResolution {
  return (roomId, threadId) =>
    deps.chatRepository.fetchThreadResolution(roomId, threadId)
}

export type SaveThreadResolved = (
  roomId: string,
  threadId: string,
  isResolved: boolean,
  input: InputMethod
) => Promise<Result<SaveRedactionError>>

/** Marks a thread resolved, or open again (DECISION.md D56). */
export function makeSaveThreadResolved(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SaveThreadResolved {
  const { chatRepository, analytics } = deps
  return async (roomId, threadId, isResolved, input) => {
    analytics.track({
      name: 'thread_resolved_changed',
      roomId,
      isResolved,
      input
    })
    const result = await chatRepository.saveThreadResolved(
      roomId,
      threadId,
      isResolved
    )
    if (!result.ok) {
      analytics.track({
        name: 'thread_resolved_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type FetchThreadFollow = (
  roomId: string,
  threadId: string
) => Promise<ThreadFollow>

export function makeFetchThreadFollow(deps: {
  chatRepository: ChatRepository
}): FetchThreadFollow {
  return (roomId, threadId) =>
    deps.chatRepository.fetchThreadFollow(roomId, threadId)
}

export type SaveThreadPref = (
  roomId: string,
  threadId: string,
  pref: ThreadPref,
  input: InputMethod
) => Promise<Result<SaveRedactionError>>

/** Follows, unfollows or mutes a thread (DECISION.md D60). */
export function makeSaveThreadPref(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SaveThreadPref {
  const { chatRepository, analytics } = deps
  return async (roomId, threadId, pref, input) => {
    analytics.track({ name: 'thread_follow_changed', roomId, pref, input })
    const result = await chatRepository.saveThreadPref(roomId, threadId, pref)
    if (!result.ok) {
      analytics.track({
        name: 'thread_follow_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type ReplyInThreadError =
  'empty_message' | 'unknown_command' | SendMessageError

export type ReplyInThread = (
  roomId: string,
  threadId: string,
  text: string,
  input: InputMethod,
  mentions?: readonly Mention[],
  commands?: readonly BotCommand[]
) => Promise<Result<ReplyInThreadError>>

export function makeReplyInThread(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): ReplyInThread {
  const { chatRepository, analytics } = deps

  return async (
    roomId,
    threadId,
    text,
    input,
    mentions = [],
    commands = []
  ) => {
    const trimmed = normalizeMessageText(text)
    const prepared = prepareCommandText(trimmed ?? '', commands)
    const named = keepPresentMentions(prepared.text, mentions)
    analytics.track({
      name: 'thread_reply_sent',
      roomId,
      input,
      mentionCount: named.length,
      isBotCommand: prepared.command !== null
    })
    const result: Result<ReplyInThreadError> =
      trimmed === null
        ? { ok: false, error: 'empty_message' }
        : prepared.unknownCommand !== null
          ? { ok: false, error: 'unknown_command' }
          : await chatRepository.saveThreadReply(
              roomId,
              threadId,
              prepared.text,
              named,
              prepared.command,
              prepared.isEmote
            )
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

export type FetchLinkPreview = (url: string) => Promise<LinkPreview | null>

/** The preview of a link under the pointer; not a user action. */
export function makeFetchLinkPreview(deps: {
  chatRepository: ChatRepository
}): FetchLinkPreview {
  return url => deps.chatRepository.fetchLinkPreview(url)
}
