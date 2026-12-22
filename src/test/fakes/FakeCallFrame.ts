import {
  CALL_FRAME_CONTAINER_WAIT_MS,
  type CallFrame,
  type CallFrameError,
  type CallFrameHandlers,
  type CallFrameOptions,
  type CallFrameResult
} from '@/application/ports/CallFrame'

export class FakeCallFrame implements CallFrame {
  readonly opened: {
    options: CallFrameOptions
    handlers: CallFrameHandlers
  }[] = []
  closeCount = 0
  readonly closeCounts: number[] = []
  openError: CallFrameError | null = null
  container: HTMLElement | null = null
  #isClosed = false
  #isOpen = false
  #drawnIn: HTMLElement | null = null
  #wake: (() => void) | null = null

  constructor(private readonly options: { strict?: boolean } = {}) {}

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

  joined(): void {
    this.#last()?.handlers.onJoined()
  }

  left(): void {
    this.#last()?.handlers.onLeft()
  }

  fail(code: string): void {
    this.#last()?.handlers.onError(code)
  }

  #last(): { handlers: CallFrameHandlers } | undefined {
    return this.#isClosed ? undefined : this.opened.at(-1)
  }
}
