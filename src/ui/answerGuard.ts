export const QUESTION_CHANNEL = 'twake-chat.question'
const ANSWER_LOCK = (questionId: string): string =>
  `twake-chat.answer:${questionId}`
const ANSWERED_KEY = 'twake-chat.answered:'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // ponytail: storage blocked, the lock alone keeps the tabs in turn
  }
}

/** Forgets the marks of questions that closed: their value is their expiry. */
function pruneAnswered(now: number): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(ANSWERED_KEY)) continue
      if (Number(localStorage.getItem(key)) <= now) {
        localStorage.removeItem(key)
      }
    }
  } catch {
    // Nothing to prune
  }
}

/**
 * Lets one answer to a question go out from all the tabs of the origin: in a
 * page that runs its own Matrix client (no shared worker) the worker cannot
 * tell the tabs apart. Inside a Web Lock a mark in the storage says the
 * question is answered; a send that fails takes it back. The other tabs hear
 * `answered` on the channel. `closesAt` is the mark's expiry.
 */
export async function answerOnce<R extends { ok: boolean }>(
  question: { questionId: string; closesAt: number },
  send: () => Promise<R>
): Promise<R | { ok: false; error: 'already_answered' }> {
  const key = ANSWERED_KEY + question.questionId
  const run = async (): Promise<
    R | { ok: false; error: 'already_answered' }
  > => {
    pruneAnswered(Date.now())
    if (read(key) !== null) return { ok: false, error: 'already_answered' }
    write(key, String(question.closesAt))
    const result = await send()
    if (result.ok) {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(QUESTION_CHANNEL)
        channel.postMessage({ type: 'answered', id: question.questionId })
        channel.close()
      }
    } else {
      write(key, null)
    }
    return result
  }
  return 'locks' in navigator
    ? navigator.locks.request(ANSWER_LOCK(question.questionId), run)
    : run()
}
