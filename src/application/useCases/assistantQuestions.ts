import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type AskedQuestion,
  type AssistantQuestions,
  type SaveQuestionAnswerError
} from '@/application/ports/AssistantQuestions'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type Timelines } from '@/application/ports/Timelines'
import { findOpenQuestion } from '@/domain/assistantQuestion'
import { botOf } from '@/domain/bot'
import { type Result } from '@/domain/result'

/**
 * The questions of the assistant room, for the client that holds the
 * timelines (the shared worker). Answered ids are remembered: two tabs that
 * click never send two answers, and an answered question is not offered
 * again while its answer is on its way.
 */
export function makeAssistantQuestions(deps: {
  chatRepository: Pick<ChatRepository, 'subscribe' | 'fetchRoomThreads'>
  timelines: Pick<Timelines, 'fetchRoomMessages'>
  messageSender: Pick<MessageSender, 'saveMessage'>
  now?: () => number
}): AssistantQuestions {
  const { chatRepository, timelines, messageSender, now = Date.now } = deps
  const answered = new Set<string>()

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
        const question =
          open && !answered.has(open.questionId) ? { ...open, roomId } : null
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
    },
    saveAnswer: async (roomId, questionId, text) => {
      if (answered.has(questionId)) {
        return { ok: false, error: 'already_answered' }
      }
      answered.add(questionId)
      const result = await messageSender.saveMessage(roomId, text, {
        replyToId: null,
        mentions: [],
        command: null,
        isEmote: false
      })
      // A failed answer may be tried again
      if (!result.ok) answered.delete(questionId)
      return result.ok ? { ok: true } : result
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
      const bot = botOf(await botProvisioning.fetchMyBot())
      const askerIds = [
        ...(bot ? [bot.userId] : []),
        ...extraAskerIds.filter(id => id !== bot?.userId)
      ]
      if (askerIds.length === 0) return
      // ponytail: one m.direct lookup per asker at each change; cheap in the
      // worker, a room-change event would do if it is not
      const look = async (askerId: string): Promise<void> => {
        const roomId = await roomManagement.fetchDirectRoomId(askerId)
        const current = watched.get(askerId)
        if (isStopped || roomId === null || current?.roomId === roomId) return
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

export type AnswerQuestion = (
  question: Pick<AskedQuestion, 'roomId' | 'questionId'>,
  text: string,
  answer: 'yes' | 'no',
  input: InputMethod
) => Promise<Result<SaveQuestionAnswerError>>

/** The answer of a card: « Oui » or « Non » as the user would type it. */
export function makeAnswerQuestion(deps: {
  assistantQuestions: Pick<AssistantQuestions, 'saveAnswer'>
  analytics: Analytics
}): AnswerQuestion {
  const { assistantQuestions, analytics } = deps
  return async ({ roomId, questionId }, text, answer, input) => {
    const result = await assistantQuestions.saveAnswer(roomId, questionId, text)
    if (result.ok) {
      analytics.track({
        name: 'assistant_question_answered',
        roomId,
        answer,
        input
      })
    }
    return result
  }
}
