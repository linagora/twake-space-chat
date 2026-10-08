import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ChatRepository,
  type RoomRequestError
} from '@/application/ports/ChatRepository'
import { prepareOutgoing } from '@/domain/botCommand'
import { isRoomMention } from '@/domain/mention'
import { type Message } from '@/domain/message'
import { type Result } from '@/domain/result'
import { type ThreadResolution } from '@/domain/thread'
import { type ThreadFollow, type ThreadPref } from '@/domain/threadFollow'

import {
  type SendMessageOptions,
  type SendMessageUseCaseError
} from './sendMessage'
import { tracked } from './tracked'

export type FetchThreadMessages = (
  roomId: string,
  threadId: string
) => Promise<readonly Message[] | null>

export function makeFetchThreadMessages(deps: {
  chatRepository: Pick<ChatRepository, 'fetchThreadMessages'>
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
  chatRepository: Pick<ChatRepository, 'fetchThreadResolution'>
}): FetchThreadResolution {
  return (roomId, threadId) =>
    deps.chatRepository.fetchThreadResolution(roomId, threadId)
}

export type SaveThreadResolved = (
  roomId: string,
  threadId: string,
  isResolved: boolean,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Marks a thread resolved, or open again (DECISION.md D56). */
export function makeSaveThreadResolved(deps: {
  chatRepository: Pick<ChatRepository, 'saveThreadResolved'>
  analytics: Analytics
}): SaveThreadResolved {
  const { chatRepository, analytics } = deps
  return (roomId, threadId, isResolved, input) =>
    tracked(
      analytics,
      {
        name: 'thread_resolved_changed',
        roomId,
        isResolved,
        input
      },
      () => chatRepository.saveThreadResolved(roomId, threadId, isResolved),
      errorCode => ({ name: 'thread_resolved_failed', roomId, errorCode })
    )
}

export type FetchThreadFollow = (
  roomId: string,
  threadId: string
) => Promise<ThreadFollow>

export function makeFetchThreadFollow(deps: {
  chatRepository: Pick<ChatRepository, 'fetchThreadFollow'>
}): FetchThreadFollow {
  return (roomId, threadId) =>
    deps.chatRepository.fetchThreadFollow(roomId, threadId)
}

export type SaveThreadPref = (
  roomId: string,
  threadId: string,
  pref: ThreadPref,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/** Follows, unfollows or mutes a thread (DECISION.md D60). */
export function makeSaveThreadPref(deps: {
  chatRepository: Pick<ChatRepository, 'saveThreadPref'>
  analytics: Analytics
}): SaveThreadPref {
  const { chatRepository, analytics } = deps
  return (roomId, threadId, pref, input) =>
    tracked(
      analytics,
      { name: 'thread_follow_changed', roomId, pref, input },
      () => chatRepository.saveThreadPref(roomId, threadId, pref),
      errorCode => ({ name: 'thread_follow_failed', roomId, errorCode })
    )
}

/** `mentions` and `commands`: as in `SendMessage`. */
export type ReplyInThread = (
  roomId: string,
  threadId: string,
  text: string,
  options: Omit<SendMessageOptions, 'replyToId'>
) => Promise<Result<SendMessageUseCaseError>>

export function makeReplyInThread(deps: {
  chatRepository: Pick<ChatRepository, 'saveThreadReply'>
  analytics: Analytics
}): ReplyInThread {
  const { chatRepository, analytics } = deps

  return async (
    roomId,
    threadId,
    text,
    { input, mentions = [], commands = [] }
  ) => {
    const outgoing = prepareOutgoing(text, mentions, commands)
    analytics.track({
      name: 'thread_reply_sent',
      roomId,
      input,
      mentionCount: outgoing.mentions.filter(m => !isRoomMention(m)).length,
      isBotCommand: outgoing.command !== null
    })
    const result: Result<SendMessageUseCaseError> = outgoing.error
      ? { ok: false, error: outgoing.error }
      : await chatRepository.saveThreadReply(roomId, threadId, outgoing.text, {
          mentions: outgoing.mentions,
          command: outgoing.command,
          isEmote: outgoing.isEmote
        })
    analytics.track(
      result.ok
        ? { name: 'thread_reply_succeeded', roomId }
        : { name: 'thread_reply_failed', roomId, errorCode: result.error }
    )
    return result
  }
}
