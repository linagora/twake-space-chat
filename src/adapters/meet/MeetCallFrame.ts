import {
  CALL_FRAME_CONTAINER_WAIT_MS,
  type CallFrame,
  type CallFrameHandlers,
  type CallFrameOptions,
  type CallFrameResult
} from '@/application/ports/CallFrame'
import { isServiceUrl } from '@/domain/serviceUrl'

import { meetRoomOf } from './MeetActions'

const SOURCE = 'twake-meet-embed'
const UNAVAILABLE: CallFrameResult = { ok: false, error: 'frame_unavailable' }

/** The origin of Meet, or null: not a safe URL for a token, or with credentials. */
function meetOriginOf(meetUrl: string): string | null {
  if (!isServiceUrl(meetUrl)) return null
  const url = new URL(meetUrl)
  return url.username || url.password ? null : url.origin
}

interface Live {
  iframe: HTMLIFrameElement
  /** The window of `iframe`, read once it is in the container. */
  frameWindow: Window
  origin: string
  join: object
  handlers: CallFrameHandlers
  timer: ReturnType<typeof setTimeout>
  listener: (event: MessageEvent) => void
  onViolation: (event: Event) => void
  isDone: boolean
  isReady: boolean
  isJoined: boolean
  joinsSent: number
}

const post = (live: Live, message: object): void => {
  live.frameWindow.postMessage(
    { source: SOURCE, v: 1, ...message },
    live.origin
  )
}

interface Heard {
  type: unknown
  code: unknown
  reason: unknown
}

const isFromFrame = (live: Live, event: MessageEvent): boolean =>
  event.origin === live.origin && event.source === live.frameWindow

const isRecord = (data: unknown): data is Record<string, unknown> =>
  typeof data === 'object' && data !== null && !Array.isArray(data)

/** The message of twake-meet-embed v1 sent by our frame, or null. */
function recognize(live: Live, event: MessageEvent): Heard | null {
  const data: unknown = event.data
  if (!isFromFrame(live, event) || !isRecord(data)) return null
  const { source, v, type, code, reason } = data
  return source === SOURCE && v === 1 ? { type, code, reason } : null
}

const FRAME_DIRECTIVES = ['frame-src', 'child-src']

/** A CSP violation of Chat that forbids the frame of Meet (`frame-src`). */
function isFrameBlocked(live: Live, event: Event): boolean {
  const { blockedURI, effectiveDirective, violatedDirective } =
    event as SecurityPolicyViolationEvent
  const isMeet =
    blockedURI === live.origin || blockedURI.startsWith(`${live.origin}/`)
  return (
    isMeet &&
    [effectiveDirective, violatedDirective].some(directive =>
      FRAME_DIRECTIVES.includes(directive)
    )
  )
}

function styleFrame(iframe: HTMLIFrameElement): void {
  Object.assign(iframe.style, {
    width: '100%',
    height: '100%',
    border: '0',
    display: 'block'
  })
}

/**
 * The call drawn by the page `/embed/<room>` of Meet (twake-meet-embed v1):
 * an iframe in the element the screen attached, spoken to by `postMessage` to
 * its exact origin. The LiveKit token goes in a message, never in the URL.
 */
export class MeetCallFrame implements CallFrame {
  #container: HTMLElement | null = null
  #wake: (() => void) | null = null
  #live: Live | null = null

  constructor(private readonly options: { readyTimeoutMs?: number } = {}) {}

  attach(container: HTMLElement | null): void {
    if (container === null) {
      this.#container = null
      const live = this.#live
      if (live) {
        this.#teardown(live, false)
        live.handlers.onLeft()
      }
      return
    }
    if (this.#live) return
    this.#container = container
    this.#wake?.()
  }

  #teardown(live: Live, leave: boolean): void {
    if (live.isDone) return
    live.isDone = true
    clearTimeout(live.timer)
    if (leave) post(live, { type: 'leave' })
    window.removeEventListener('message', live.listener)
    document.removeEventListener('securitypolicyviolation', live.onViolation)
    live.iframe.remove()
    // `isDone` above makes an old frame's close a no-op, so this is the live one
    this.#live = null
  }

  async #waitForContainer(): Promise<HTMLElement | null> {
    if (!this.#container) {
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
    }
    return this.#container
  }

  async open(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): Promise<CallFrameResult> {
    const origin = meetOriginOf(options.meetUrl)
    const room = meetRoomOf(options.server.token)
    if (!origin || !room) return UNAVAILABLE
    if (this.#live) this.#teardown(this.#live, true)
    const container = await this.#waitForContainer()
    if (!container) return UNAVAILABLE
    const iframe = document.createElement('iframe')
    iframe.setAttribute('src', `${origin}/embed/${room}`)
    const label = container.getAttribute('aria-label')
    if (label) iframe.title = label
    iframe.setAttribute(
      'allow',
      'camera; microphone; display-capture; fullscreen; autoplay'
    )
    iframe.setAttribute('referrerpolicy', 'origin')
    styleFrame(iframe)
    container.append(iframe)
    const { contentWindow: frameWindow } = iframe
    if (!frameWindow) {
      iframe.remove()
      return UNAVAILABLE
    }
    const live: Live = {
      iframe,
      frameWindow,
      origin,
      handlers,
      join: {
        type: 'join',
        token: options.server.token,
        audio: options.withMicrophone,
        video: options.withCamera
      },
      timer: setTimeout(() => {
        handlers.onError('unreachable')
      }, this.options.readyTimeoutMs ?? 15_000),
      listener: event => {
        this.#hear(live, event)
      },
      onViolation: event => {
        this.#blocked(live, event)
      },
      isDone: false,
      isReady: false,
      isJoined: false,
      joinsSent: 0
    }
    window.addEventListener('message', live.listener)
    document.addEventListener('securitypolicyviolation', live.onViolation)
    this.#live = live
    return {
      ok: true,
      close: () => {
        this.#teardown(live, true)
      }
    }
  }

  /** The browser refused the frame: no `ready` will come, say so at once. */
  #blocked(live: Live, event: Event): void {
    if (live.isDone || live.isReady || !isFrameBlocked(live, event)) return
    this.#teardown(live, false)
    live.handlers.onError('unreachable')
  }

  #hear(live: Live, event: MessageEvent): void {
    const message = recognize(live, event)
    if (message) this.#dispatch(live, message)
  }

  #dispatch(live: Live, { type, code, reason }: Heard): void {
    const { handlers } = live
    if (type === 'ready') {
      this.#ready(live)
    } else if (type === 'joined') {
      live.isJoined = true
      handlers.onJoined()
    } else if (type === 'left' && typeof reason === 'string') {
      handlers.onLeft()
    } else if (type === 'error' && typeof code === 'string') {
      handlers.onError(code)
    }
  }

  /** `ready` comes once per page: a second one is Meet loaded again. */
  #ready(live: Live): void {
    clearTimeout(live.timer)
    live.isReady = true
    if (live.isJoined) {
      this.#teardown(live, false)
      live.handlers.onLeft()
    } else if (live.joinsSent < 2) {
      live.joinsSent += 1
      post(live, live.join)
    }
  }
}
