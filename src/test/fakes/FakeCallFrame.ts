import {
  type CallFrame,
  type CallFrameError,
  type CallFrameHandlers,
  type CallFrameOptions,
  type CallFrameResult
} from '@/application/ports/CallFrame'

/** A call frame without a page of Meet: the test fires what the frame would. */
export class FakeCallFrame implements CallFrame {
  /** Every open, in order. */
  readonly opened: {
    options: CallFrameOptions
    handlers: CallFrameHandlers
  }[] = []
  /** How many times a frame was closed by the caller. */
  closeCount = 0
  /** How many times each open (same index as `opened`) was closed. */
  readonly closeCounts: number[] = []
  /** The next opens fail with this error. */
  openError: CallFrameError | null = null
  #isClosed = false

  open(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): Promise<CallFrameResult> {
    if (this.openError) {
      return Promise.resolve({ ok: false, error: this.openError })
    }
    this.#isClosed = false
    const index = this.opened.push({ options, handlers }) - 1
    this.closeCounts[index] = 0
    return Promise.resolve({
      ok: true,
      close: () => {
        this.closeCount += 1
        this.closeCounts[index] = (this.closeCounts[index] ?? 0) + 1
        this.#isClosed = true
      }
    })
  }

  /** The frame says the user is in the room. */
  joined(): void {
    this.#last()?.handlers.onJoined()
  }

  /** The frame says the user left. */
  left(): void {
    this.#last()?.handlers.onLeft()
  }

  /** The frame says it failed. */
  fail(code: string): void {
    this.#last()?.handlers.onError(code)
  }

  /** Nothing is heard from a frame once the caller closed it. */
  #last(): { handlers: CallFrameHandlers } | undefined {
    return this.#isClosed ? undefined : this.opened.at(-1)
  }
}
