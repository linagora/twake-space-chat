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

/**
 * The call of a room drawn by the Meet service of the workplace, a Cozy
 * intent (OPEN io.cozy.visio.rooms) as the composer of Twake Mail: the stack
 * creates the intent, the LiveKit token goes in its data, never in a URL.
 * Data: `{ room, token, audio, video, displayName? }`, `room` being the Meet
 * room of the token (`meetRoomOf`, as the iframe of `MeetCallFrame`), which
 * the service page needs; `displayName` is left out when unknown.
 * Closing asks the service to leave (`{ leave: true }`), then removes the
 * frame at once; the page also leaves on pagehide.
 */
export class CozyIntentCallFrame implements CallFrame {
  readonly #stack: WorkplaceStack
  #container: HTMLElement | null = null
  #wake: (() => void) | null = null
  #live: Live | null = null
  /** Each open, and each loss of the element, starts a new run */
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

  /** Asks the service to leave, then removes the frame in the same tick. */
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

  /** Ends the call on the word of the service: said once, then silent. */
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
    // No await when the element is there: a loss of it is seen by `run`
    const container = this.#container ?? (await this.#waitForContainer())
    if (!container) return UNAVAILABLE
    let sdk: Sdk
    try {
      sdk = await this.#stack.sdk()
      // eslint-disable-next-line no-restricted-syntax -- expected: no sign-in to the stack means no frame
    } catch {
      return UNAVAILABLE
    }
    // Left or closed during the sign-in: no frame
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
    // cozy-interapp makes the frame once the stack answered the intent, and
    // its stop does nothing before: closed meanwhile, it goes as soon as made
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

  /** `{ event: 'joined' | 'left' | 'error', code }` of the service of Meet. */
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
