import {
  type AskedQuestion,
  type AssistantQuestions
} from '@/application/ports/AssistantQuestions'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'

import {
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
  notify: () => void
  tick: (ms: number) => void
} {
  let now = NOW
  let notify: () => void = () => undefined
  const questions = makeAssistantQuestions({
    chatRepository: {
      subscribe: listener => {
        notify = () => {
          listener([{ kind: 'all' }])
        }
        return () => undefined
      },
      fetchRoomThreads: () => Promise.resolve([])
    },
    timelines: { fetchRoomMessages: () => Promise.resolve(messages) },
    now: () => now
  })
  return {
    questions,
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
})

describe('watching the questions of the assistant', () => {
  function makeWatch(
    rooms: Map<string, string>,
    fetchMyBot: () => Promise<{
      userId: string
      deviceId: string
      masterKey: string
    }> = () => Promise.resolve({ userId: BOT, deviceId: 'D', masterKey: 'k' })
  ): {
    watch: ReturnType<typeof makeWatchQuestions>
    subscribeQuestions: jest.Mock
    listeners: Map<string, (question: AskedQuestion | null) => void>
    stops: string[]
    notify: () => void
    settle: () => Promise<unknown>
  } {
    let notify: () => void = () => undefined
    const stops: string[] = []
    const listeners = new Map<
      string,
      (question: AskedQuestion | null) => void
    >()
    const subscribeQuestions = jest.fn(
      (
        roomId: string,
        _askers: readonly string[],
        listener: (question: AskedQuestion | null) => void
      ) => {
        listeners.set(roomId, listener)
        return () => {
          stops.push(roomId)
        }
      }
    )
    const watch = makeWatchQuestions({
      botProvisioning: { fetchMyBot },
      roomManagement: {
        fetchDirectRoomId: userId => Promise.resolve(rooms.get(userId) ?? null)
      },
      chatRepository: {
        subscribe: listener => {
          notify = () => {
            listener([{ kind: 'all' }])
          }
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
      listeners,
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

  it('does not subscribe when stopped before ToM answers', async () => {
    let answer: (bot: {
      userId: string
      deviceId: string
      masterKey: string
    }) => void = () => undefined
    const { watch, subscribeQuestions, settle } = makeWatch(
      new Map([[BOT, ROOM]]),
      () =>
        new Promise(resolve => {
          answer = resolve
        })
    )

    const stop = watch([], jest.fn())
    stop()
    answer({ userId: BOT, deviceId: 'D', masterKey: 'k' })
    await settle()

    expect(subscribeQuestions).not.toHaveBeenCalled()
  })

  it('drops the question of a room that is gone', async () => {
    const rooms = new Map([[BOT, ROOM]])
    const { watch, listeners, stops, notify, settle } = makeWatch(rooms)
    const listener = jest.fn()

    watch([], listener)
    await settle()
    listeners.get(ROOM)?.({
      ...asked(),
      questionId: 'q1',
      messageId: '$q',
      closesAt: NOW + MINUTE,
      text: 'x',
      roomId: ROOM
    })
    expect(listener).toHaveBeenLastCalledWith([
      expect.objectContaining({ questionId: 'q1' })
    ])
    rooms.delete(BOT)
    notify()
    await settle()

    expect(stops).toEqual([ROOM])
    expect(listener).toHaveBeenLastCalledWith([])
  })

  it('still watches the creator when ToM does not answer', async () => {
    const { watch, subscribeQuestions, settle } = makeWatch(
      new Map([['@creator:t', '!creator:t']]),
      () => Promise.reject(new Error('ToM down'))
    )

    watch(['@creator:t'], jest.fn())
    await settle()

    expect(subscribeQuestions).toHaveBeenCalledWith(
      '!creator:t',
      ['@creator:t'],
      expect.any(Function)
    )
  })
})
