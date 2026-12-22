import { type Sdk } from '@linagora/twake-sdk'
import { type StartedIntent } from 'cozy-interapp'

import { intentsOf, type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { READY_TIMEOUT_MS } from '@/adapters/mail/TwakeMailComposer'
import {
  CALL_FRAME_CONTAINER_WAIT_MS,
  type CallFrame,
  type CallFrameHandlers,
  type CallFrameOptions,
  type CallFrameResult
} from '@/application/ports/CallFrame'
import { ignoreExpected } from '@/domain/expected'

import { meetRoomOf } from './MeetActions'
import { watchServiceFrames } from './frameAccess'

const UNAVAILABLE: CallFrameResult = { ok: false, error: 'frame_unavailable' }

interface Live {
  started: StartedIntent
  timer: ReturnType<typeof setTimeout>
  handlers: CallFrameHandlers
  isDone: boolean
  unwatch: () => void
}

export class CozyIntentCallFrame implements CallFrame {
  readonly #stack: WorkplaceStack
  #container: HTMLElement | null = null
  #wake: (() => void) | null = null
  #live: Live | null = null
  #run = 0

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
  }

  attach(container: HTMLElement | null): void {
    if (container === null) {
      this.#container = null
      this.#run += 1
      const live = this.#live
      if (live) {
        this.#leave(live)
        live.handlers.onLeft()
      }
      return
    }
    if (this.#live) return
    this.#container = container
    this.#wake?.()
  }

  #leave(live: Live): void {
    if (!live.isDone) {
      try {
        live.started.sendData({ leave: true })
        // eslint-disable-next-line no-restricted-syntax -- closing never throws, the frame goes anyway
      } catch {
        // the service gets no word, the frame is removed all the same
      }
    }
    this.#teardown(live)
  }

  #teardown(live: Live): void {
    if (live.isDone) return
    live.isDone = true
    live.unwatch()
    clearTimeout(live.timer)
    live.started.stop()
    this.#live = null
  }

  #finish(live: Live, say: () => void): void {
    if (live.isDone) return
    this.#teardown(live)
    say()
  }

  async #waitForContainer(): Promise<HTMLElement | null> {
    await new Promise<void>(resolve => {
      const timer = setTimeout(() => {
        this.#wake = null
        resolve()
      }, CALL_FRAME_CONTAINER_WAIT_MS)
      this.#wake = () => {
        clearTimeout(timer)
        this.#wake = null
        resolve()
      }
    })
    return this.#container
  }

  async open(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): Promise<CallFrameResult> {
    const room = meetRoomOf(options.server.token)
    if (!room) return UNAVAILABLE
    if (this.#live) this.#teardown(this.#live)
    this.#run += 1
    const run = this.#run
    const container = this.#container ?? (await this.#waitForContainer())
    if (!container) return UNAVAILABLE
    let sdk: Sdk
    try {
      sdk = await this.#stack.sdk()
    } catch (error) {
      ignoreExpected(error, 'no sign-in to the stack means no frame')
      return UNAVAILABLE
    }
    if (run !== this.#run) return UNAVAILABLE
    const creation = intentsOf(sdk).create('OPEN', 'io.cozy.visio.rooms', {
      room,
      token: options.server.token,
      audio: options.withMicrophone,
      video: options.withCamera,
      ...(options.displayName === undefined
        ? {}
        : { displayName: options.displayName })
    })
    const unwatch = watchServiceFrames(container)
    const live: Live = {
      started: creation.start(container, {
        onReadyToUse: () => {
          clearTimeout(live.timer)
        },
        onResult: (result: unknown) => {
          this.#hear(live, result)
        }
      }),
      timer: setTimeout(() => {
        this.#finish(live, () => {
          handlers.onError('unreachable')
        })
      }, READY_TIMEOUT_MS),
      handlers,
      isDone: false,
      unwatch
    }
    this.#live = live
    void Promise.allSettled([creation]).then(() => {
      if (live.isDone) live.started.stop()
      return null
    })
    void Promise.allSettled([live.started]).then(([end]) => {
      this.#finish(live, () => {
        if (end.status === 'fulfilled') handlers.onLeft()
        else handlers.onError('intent_failed')
      })
      return null
    })
    return {
      ok: true,
      close: () => {
        this.#leave(live)
      }
    }
  }

  #hear(live: Live, result: unknown): void {
    if (live.isDone || typeof result !== 'object' || result === null) return
    const { onJoined, onLeft, onError } = live.handlers
    const { event, code } = result as { event?: unknown; code?: unknown }
    if (event === 'joined') onJoined()
    else if (event === 'left') this.#finish(live, onLeft)
    else if (event === 'error' && typeof code === 'string') {
      this.#finish(live, () => {
        onError(code)
      })
    }
  }
}
