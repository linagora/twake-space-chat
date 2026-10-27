/** @jest-environment jsdom */
import { answerOnce } from './answerGuard'

const USER = '@a:hs.test'
const QUESTION = { questionId: 'q1', closesAt: Date.now() + 60_000 }

/** Web Locks as the browser gives them: one holder at a time per name. */
function stubLocks(): void {
  const tails = new Map<string, Promise<unknown>>()
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: (name: string, run: () => Promise<unknown>) => {
        const next = (tails.get(name) ?? Promise.resolve()).then(run)
        tails.set(
          name,
          next.catch(() => undefined)
        )
        return next
      }
    }
  })
}

describe('answerOnce', () => {
  beforeEach(() => {
    localStorage.clear()
    stubLocks()
  })
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'locks')
  })

  it('sends one answer when two tabs click together', async () => {
    const send = jest.fn().mockResolvedValue({ ok: true })

    const [first, second] = await Promise.all([
      answerOnce(QUESTION, send, USER),
      answerOnce(QUESTION, send, USER)
    ])

    expect(send).toHaveBeenCalledTimes(1)
    expect([first.ok, second.ok].sort()).toEqual([false, true])
    expect(second).toEqual({ ok: false, error: 'already_answered' })
  })

  it('lets a failed answer be tried again', async () => {
    const send = jest
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true })

    expect((await answerOnce(QUESTION, send, USER)).ok).toBe(false)
    expect((await answerOnce(QUESTION, send, USER)).ok).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('frees the question when the send throws', async () => {
    const send = jest
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ ok: true })

    await expect(answerOnce(QUESTION, send, USER)).rejects.toThrow('network')
    expect(localStorage.getItem(`twake-chat.answered:${USER}|q1`)).toBeNull()
    expect((await answerOnce(QUESTION, send, USER)).ok).toBe(true)
  })

  it('holds a short mark while the send goes, which expires', async () => {
    // Without Web Locks the second call is not queued behind the first
    Reflect.deleteProperty(navigator, 'locks')
    const LONG = { questionId: 'q1', closesAt: Date.now() + 3_600_000 }
    let mark: string | null = null
    let release: (value: { ok: true }) => void = () => undefined
    const pending = answerOnce(
      LONG,
      () =>
        new Promise<{ ok: true }>(resolve => {
          mark = localStorage.getItem(`twake-chat.answered:${USER}|q1`)
          release = resolve
        }),
      USER
    )

    expect(Number(mark)).toBeLessThanOrEqual(Date.now() + 60_000)
    expect(Number(mark)).toBeLessThan(LONG.closesAt)
    // The tab died: a minute later the mark is stale and is pruned
    localStorage.setItem(
      `twake-chat.answered:${USER}|q1`,
      String(Date.now() - 1)
    )
    const send = jest.fn().mockResolvedValue({ ok: true })
    expect((await answerOnce(LONG, send, USER)).ok).toBe(true)
    release({ ok: true })
    await pending
  })

  it('forgets the marks of questions that closed', async () => {
    localStorage.setItem(
      `twake-chat.answered:${USER}|old`,
      String(Date.now() - 1)
    )

    await answerOnce(QUESTION, () => Promise.resolve({ ok: true }), USER)

    expect(localStorage.getItem(`twake-chat.answered:${USER}|old`)).toBeNull()
    expect(localStorage.getItem(`twake-chat.answered:${USER}|q1`)).toBe(
      String(QUESTION.closesAt)
    )
  })

  it('still answers once without Web Locks', async () => {
    Reflect.deleteProperty(navigator, 'locks')
    const send = jest.fn().mockResolvedValue({ ok: true })

    await answerOnce(QUESTION, send, USER)
    await answerOnce(QUESTION, send, USER)

    expect(send).toHaveBeenCalledTimes(1)
  })

  it('keeps the marks of two accounts apart', async () => {
    const send = jest.fn().mockResolvedValue({ ok: true })

    await answerOnce(QUESTION, send, USER)
    const other = await answerOnce(QUESTION, send, '@b:hs.test')

    expect(other.ok).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
  })
})
