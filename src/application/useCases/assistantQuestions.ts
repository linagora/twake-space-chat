import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type AskedQuestion,
  type AssistantQuestions
} from '@/application/ports/AssistantQuestions'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type Timelines } from '@/application/ports/Timelines'
import { findOpenQuestion } from '@/domain/assistantQuestion'
import { botOf } from '@/domain/bot'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

/**
 * The questions of the assistant room, for the client that holds the
 * timelines (the shared worker). The answer goes out as a typed message
 * would, guarded by `answerOnce` in the tab (D193).
 */
export function makeAssistantQuestions(deps: {
  chatRepository: Pick<ChatRepository, 'subscribe' | 'fetchRoomThreads'>
  timelines: Pick<Timelines, 'fetchRoomMessages'>
  now?: () => number
}): AssistantQuestions {
  const { chatRepository, timelines, now = Date.now } = deps

  return {
    subscribeQuestions: (roomId, askerIds, listener) => {
      let isStopped = false
      let lastId: string | null = null
      let timer: ReturnType<typeof setTimeout> | undefined
      let run = 0
      const check = async (): Promise<void> => {
        const mine = ++run
        const [messages, threads] = await Promise.all([
          timelines.fetchRoomMessages(roomId),
          chatRepository.fetchRoomThreads(roomId)
        ])
        // A newer check has the later state; a stopped one tells nobody
        if (isStopped || mine !== run) return
        const open = findOpenQuestion(messages, threads, askerIds, now())
        const question = open ? { ...open, roomId } : null
        clearTimeout(timer)
        if (question) {
          timer = setTimeout(
            () => {
              void check()
            },
            Math.max(0, question.closesAt - now())
          )
        }
        const id = question?.questionId ?? null
        if (id === lastId) return
        lastId = id
        listener(question)
      }
      const stop = chatRepository.subscribe(() => {
        void check().catch(() => undefined)
      })
      void check().catch(() => undefined)
      return () => {
        isStopped = true
        clearTimeout(timer)
        stop()
      }
    }
  }
}

/**
 * Tells the listener of the open question of the assistant of the user (the
 * one ToM gives), or of `extraAskerIds` (the creator of the platform), each
 * in its direct room with the user. The rooms are looked for again at each
 * change: they are known once the client synced its direct rooms, and the
 * assistant gets a new one after /delete (D152).
 */
export type WatchQuestions = (
  extraAskerIds: readonly string[],
  listener: (questions: readonly AskedQuestion[]) => void
) => () => void

export function makeWatchQuestions(deps: {
  botProvisioning: Pick<BotProvisioning, 'fetchMyBot'>
  roomManagement: Pick<RoomManagement, 'fetchDirectRoomId'>
  chatRepository: Pick<ChatRepository, 'subscribe'>
  assistantQuestions: Pick<AssistantQuestions, 'subscribeQuestions'>
}): WatchQuestions {
  const {
    botProvisioning,
    roomManagement,
    chatRepository,
    assistantQuestions
  } = deps
  return (extraAskerIds, listener) => {
    let isStopped = false as boolean
    let stopLooking: (() => void) | undefined
    // Per asker: the room watched, its stop and its open question
    const watched = new Map<
      string,
      { roomId: string; stop: () => void; question: AskedQuestion | null }
    >()
    // Every open question, the newest first
    const tell = (): void => {
      const open = [...watched.values()].flatMap(entry =>
        entry.question ? [entry.question] : []
      )
      listener(open.sort((a, b) => b.sentAt - a.sentAt))
    }
    void (async () => {
      // The creator is watched even if ToM does not answer
      const bot = botOf(await botProvisioning.fetchMyBot().catch(() => null))
      if (isStopped) return
      const askerIds = [
        ...(bot ? [bot.userId] : []),
        ...extraAskerIds.filter(id => id !== bot?.userId)
      ]
      if (askerIds.length === 0) return
      // ponytail: runs in the tab, one RPC per asker at each change; a
      // room-change event would do if that costs
      const look = async (askerId: string): Promise<void> => {
        const roomId = await roomManagement.fetchDirectRoomId(askerId)
        const current = watched.get(askerId)
        if (isStopped) return
        if (roomId === null) {
          // The room is gone: its question goes with it
          if (current) {
            current.stop()
            watched.delete(askerId)
            tell()
          }
          return
        }
        if (current?.roomId === roomId) return
        current?.stop()
        const entry: {
          roomId: string
          stop: () => void
          question: AskedQuestion | null
        } = { roomId, stop: () => undefined, question: null }
        watched.set(askerId, entry)
        entry.stop = assistantQuestions.subscribeQuestions(
          roomId,
          [askerId],
          question => {
            entry.question = question
            tell()
          }
        )
        // The question of a room left behind goes with it
        if (current?.question) tell()
      }
      // One look per asker at a time, or two changes would watch twice
      const looking = new Set<string>()
      const lookAll = (): void => {
        for (const askerId of askerIds) {
          if (looking.has(askerId)) continue
          looking.add(askerId)
          void look(askerId)
            .catch(() => undefined)
            .finally(() => looking.delete(askerId))
        }
      }
      stopLooking = chatRepository.subscribe(lookAll)
      lookAll()
    })().catch(() => undefined)
    return () => {
      isStopped = true
      stopLooking?.()
      for (const entry of watched.values()) entry.stop()
    }
  }
}

/** The questions closed on their card (D193): stay closed on every device. */
export function makeDismissedQuestions(deps: {
  accountPrefs: Pick<
    AccountPrefs,
    'fetchDismissedQuestions' | 'saveDismissedQuestion'
  >
  analytics: Analytics
}): {
  fetchDismissedQuestions: () => Promise<ReadonlySet<string>>
  dismissQuestion: (
    id: string,
    closesAt: number
  ) => Promise<Result<RoomRequestError>>
} {
  const { accountPrefs, analytics } = deps
  return {
    fetchDismissedQuestions: async () =>
      new Set(Object.keys(await accountPrefs.fetchDismissedQuestions())),
    dismissQuestion: async (id, closesAt) => {
      const result = await accountPrefs.saveDismissedQuestion(id, closesAt)
      if (!result.ok) {
        analytics.track({
          name: 'assistant_question_dismiss_failed',
          errorCode: result.error
        })
      }
      return result
    }
  }
}

/** Whether the questions float over the app; on until the user turns it off. */
export function makeQuestionPopups(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchQuestionPopups' | 'saveQuestionPopups'>
  analytics: Analytics
}): {
  fetchQuestionPopups: () => Promise<boolean>
  saveQuestionPopups: (
    isEnabled: boolean,
    input: InputMethod
  ) => Promise<Result<RoomRequestError>>
} {
  const { accountPrefs, analytics } = deps
  return {
    fetchQuestionPopups: async () =>
      (await accountPrefs.fetchQuestionPopups()) ?? true,
    saveQuestionPopups: (isEnabled, input) =>
      tracked(
        analytics,
        { name: 'assistant_question_popups_changed', isEnabled, input },
        () => accountPrefs.saveQuestionPopups(isEnabled),
        errorCode => ({ name: 'assistant_question_popups_failed', errorCode })
      )
  }
}
