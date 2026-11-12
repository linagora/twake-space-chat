import {
  CALL_FRAME_CONTAINER_WAIT_MS,
  type CallFrame,
  type CallFrameError,
  type CallFrameHandlers,
  type CallFrameOptions,
  type CallFrameResult
} from '@/application/ports/CallFrame'

/**
 * A call frame without a page of Meet: the test fires what the frame would.
 * `strict` makes it keep the contract of the container (an `open` waits for
 * `attach`); the specs of the use cases leave it off, they have no DOM.
 */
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
  /** The element the screen attached, null when it has none. */
  container: HTMLElement | null = null
  #isClosed = false
  #isOpen = false
  #drawnIn: HTMLElement | null = null
  #wake: (() => void) | null = null

  constructor(private readonly options: { strict?: boolean } = {}) {}

  /** The element the frame open now is drawn in, null when none is. */
  get drawnIn(): HTMLElement | null {
    return this.#isOpen ? this.#drawnIn : null
  }

  attach(container: HTMLElement | null): void {
    if (container === null) {
      this.container = null
      if (this.#isOpen) {
        const handlers = this.opened.at(-1)?.handlers
        this.#isOpen = false
        this.#isClosed = true
        handlers?.onLeft()
      }
      return
    }
    if (this.#isOpen) return
    this.container = container
    this.#wake?.()
  }

  open(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): Promise<CallFrameResult> {
    if (this.openError) {
      return Promise.resolve({ ok: false, error: this.openError })
    }
    if (!this.options.strict || this.container) {
      return Promise.resolve(this.#start(options, handlers))
    }
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.#wake = null
        resolve({ ok: false, error: 'frame_unavailable' })
      }, CALL_FRAME_CONTAINER_WAIT_MS)
      this.#wake = () => {
        clearTimeout(timer)
        this.#wake = null
        resolve(this.#start(options, handlers))
      }
    })
  }

  #start(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): CallFrameResult {
    this.#isClosed = false
    this.#isOpen = true
    this.#drawnIn = this.container
    const index = this.opened.push({ options, handlers }) - 1
    this.closeCounts[index] = 0
    return {
      ok: true,
      close: () => {
        this.closeCount += 1
        this.closeCounts[index] = (this.closeCounts[index] ?? 0) + 1
        this.#isClosed = true
        this.#isOpen = false
      }
    }
  }

  /** The frame says the user is in the room. */
  joined(): void {
    this.#last()?.handlers.onJoined()
  }

  /** The frame says the user left. */
  left(): void {
    this.#last()?.handlers.onLeft()
  }

  /** The frame says it failed, with this code. */
  fail(code: string): void {
    this.#last()?.handlers.onError(code)
  }

  /** Nothing is heard from a frame once the caller closed it. */
  #last(): { handlers: CallFrameHandlers } | undefined {
    return this.#isClosed ? undefined : this.opened.at(-1)
  }
}
