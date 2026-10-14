import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type AssistantQuestions } from '@/application/ports/AssistantQuestions'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import {
  makeAnswerQuestion,
  makeWatchQuestions,
  makeAssistantQuestions
} from './assistantQuestions'

const ROOM = '!assistant:t'
const BOT = '@bot_alice:t'
const NOW = new Date('2026-10-14T20:00:00Z').getTime()
const MINUTE = 60_000

const asked = (expiresIn = MINUTE): Message =>
  aMessage({
    id: '$q',
    senderId: BOT,
    text: 'A call tomorrow at 8?',
    sentAt: NOW,
    question: { id: 'q1', expiresAt: NOW + expiresIn }
  })

function setUp(messages: readonly Message[]): {
  questions: AssistantQuestions
  saveMessage: jest.Mock
  notify: () => void
  tick: (ms: number) => void
} {
  let now = NOW
  let notify: () => void = () => undefined
  const saveMessage = jest.fn().mockResolvedValue({ ok: true })
  const questions = makeAssistantQuestions({
    chatRepository: {
      subscribe: listener => {
        notify = listener
        return () => undefined
      },
      fetchRoomThreads: () => Promise.resolve([])
    },
    timelines: { fetchRoomMessages: () => Promise.resolve(messages) },
    messageSender: { saveMessage },
    now: () => now
  })
  return {
    questions,
    saveMessage,
    notify: () => {
      notify()
    },
    tick: (ms: number) => {
      now += ms
    }
  }
}

describe('the open question of the assistant room', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('tells the listener of the open question with its room, once', async () => {
    const { questions, notify } = setUp([asked()])
    const listener = jest.fn()

    questions.subscribeQuestions(ROOM, [BOT], listener)
    await jest.advanceTimersByTimeAsync(0)
    notify()
    await jest.advanceTimersByTimeAsync(0)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        questionId: 'q1',
        messageId: '$q',
        roomId: ROOM,
        text: 'A call tomorrow at 8?'
      })
    )
  })

  it('closes it at its time', async () => {
    const { questions, tick } = setUp([asked()])
    const listener = jest.fn()
    questions.subscribeQuestions(ROOM, [BOT], listener)
    await jest.advanceTimersByTimeAsync(0)

    tick(MINUTE)
    await jest.advanceTimersByTimeAsync(MINUTE)

    expect(listener).toHaveBeenLastCalledWith(null)
  })

  it('ignores the question of a stranger', async () => {
    const { questions } = setUp([{ ...asked(), senderId: '@x:t' }])
    const listener = jest.fn()

    questions.subscribeQuestions(ROOM, [BOT], listener)
    await jest.advanceTimersByTimeAsync(0)

    expect(listener).not.toHaveBeenCalled()
  })

  it('takes one answer per question, whoever asks first', async () => {
    const { questions, saveMessage } = setUp([asked()])

    const [first, second] = await Promise.all([
      questions.saveAnswer(ROOM, 'q1', 'oui'),
      questions.saveAnswer(ROOM, 'q1', 'oui')
    ])

    expect(first).toEqual({ ok: true })
    expect(second).toEqual({ ok: false, error: 'already_answered' })
    expect(saveMessage).toHaveBeenCalledTimes(1)
  })

  it('lets a failed answer be tried again', async () => {
    const { questions, saveMessage } = setUp([asked()])
    saveMessage.mockResolvedValueOnce({ ok: false, error: 'request_failed' })

    expect((await questions.saveAnswer(ROOM, 'q1', 'oui')).ok).toBe(false)
    expect((await questions.saveAnswer(ROOM, 'q1', 'oui')).ok).toBe(true)
  })

  it('no longer offers a question that was answered', async () => {
    const { questions, notify } = setUp([asked()])
    const listener = jest.fn()
    questions.subscribeQuestions(ROOM, [BOT], listener)
    await jest.advanceTimersByTimeAsync(0)

    await questions.saveAnswer(ROOM, 'q1', 'oui')
    notify()
    await jest.advanceTimersByTimeAsync(0)

    expect(listener).toHaveBeenLastCalledWith(null)
  })
})

describe('answering from a card', () => {
  it('tracks the answer once it went out, not a refused one', async () => {
    const analytics = new InMemoryAnalytics()
    const saveAnswer = jest
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, error: 'already_answered' })
    const answer = makeAnswerQuestion({
      assistantQuestions: { saveAnswer },
      analytics
    })

    await answer({ roomId: ROOM, questionId: 'q1' }, 'oui', 'yes', 'pointer')
    await answer({ roomId: ROOM, questionId: 'q1' }, 'oui', 'yes', 'pointer')

    expect(analytics.events).toEqual([
      {
        name: 'assistant_question_answered',
        roomId: ROOM,
        answer: 'yes',
        input: 'pointer'
      }
    ])
  })
})

describe('watching the questions of the assistant', () => {
  function makeWatch(rooms: Map<string, string>): {
    watch: ReturnType<typeof makeWatchQuestions>
    subscribeQuestions: jest.Mock
    stops: string[]
    notify: () => void
    settle: () => Promise<unknown>
  } {
    let notify: () => void = () => undefined
    const stops: string[] = []
    const subscribeQuestions = jest.fn((roomId: string) => () => {
      stops.push(roomId)
    })
    const watch = makeWatchQuestions({
      botProvisioning: {
        fetchMyBot: () =>
          Promise.resolve({ userId: BOT, deviceId: 'D', masterKey: 'k' })
      },
      roomManagement: {
        fetchDirectRoomId: userId => Promise.resolve(rooms.get(userId) ?? null)
      },
      chatRepository: {
        subscribe: listener => {
          notify = listener
          return () => undefined
        }
      },
      assistantQuestions: { subscribeQuestions }
    })
    const settle = (): Promise<unknown> =>
      new Promise(resolve => setTimeout(resolve, 0))
    return {
      watch,
      subscribeQuestions,
      stops,
      notify: () => {
        notify()
      },
      settle
    }
  }

  it('waits for each room to be known, then subscribes once per asker', async () => {
    const rooms = new Map<string, string>()
    const { watch, subscribeQuestions, notify, settle } = makeWatch(rooms)

    watch(['@creator:t'], jest.fn())
    await settle()
    expect(subscribeQuestions).not.toHaveBeenCalled()

    rooms.set(BOT, ROOM)
    rooms.set('@creator:t', '!creator:t')
    notify()
    notify()
    await settle()

    expect(subscribeQuestions).toHaveBeenCalledTimes(2)
    expect(subscribeQuestions).toHaveBeenCalledWith(
      ROOM,
      [BOT],
      expect.any(Function)
    )
    expect(subscribeQuestions).toHaveBeenCalledWith(
      '!creator:t',
      ['@creator:t'],
      expect.any(Function)
    )
  })

  it('follows the new room of the assistant after /delete (D152)', async () => {
    const rooms = new Map([[BOT, ROOM]])
    const { watch, subscribeQuestions, stops, notify, settle } =
      makeWatch(rooms)

    watch([], jest.fn())
    await settle()
    rooms.set(BOT, '!new:t')
    notify()
    await settle()

    expect(stops).toEqual([ROOM])
    expect(subscribeQuestions).toHaveBeenLastCalledWith(
      '!new:t',
      [BOT],
      expect.any(Function)
    )
  })
})
