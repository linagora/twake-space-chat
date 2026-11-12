import { type CallFrame } from '@/application/ports/CallFrame'
import { type Calls } from '@/application/ports/Calls'
import { type CallChoice, type CallError } from '@/domain/call'
import { type Result } from '@/domain/result'

/** `none`: no frame; `opening`: asked, the user not yet in; `in`: in the call. */
export type FrameState = 'none' | 'opening' | 'in'

/** What `announceJoin` of the call controls takes: the user is announced. */
export interface FrameAnnounce {
  roomId: string
  focusUrl: string
  token: string
  choice: CallChoice
  isDirect: boolean
  encrypted: boolean
  threadRoot?: string
  closeFrame: () => void
  /** The try was cancelled: the announcement then undoes itself alone. */
  isCancelled: () => boolean
}

type Outcome = 'joined' | 'failed' | 'cancelled'

/** One try to open the frame of a room, up to the user being in or not. */
interface Attempt {
  roomId: string
  isCancelled: () => boolean
  cancel: () => void
  /** The frame said it left or failed: told to the try, whatever its step. */
  markGone: () => void
  isGone: () => boolean
  /** Same function for the whole try; closes the frame once, even if early. */
  close: () => void
  /** The frame is there: closes it at once if it was asked to close. */
  attach: (close: () => void) => void
  /** The first outcome wins. */
  settle: (outcome: Outcome) => void
  outcome: Promise<Outcome>
}

const newAttempt = (roomId: string): Attempt => {
  let real: (() => void) | null = null
  let isClosing = false
  let isCancelled = false
  let isGone = false
  let settle: (outcome: Outcome) => void = () => undefined
  const outcome = new Promise<Outcome>(resolve => {
    settle = resolve
  })
  return {
    roomId,
    isCancelled: () => isCancelled,
    outcome,
    settle,
    cancel: () => {
      isCancelled = true
    },
    markGone: () => {
      isGone = true
    },
    isGone: () => isGone,
    close: () => {
      if (isClosing) return
      isClosing = true
      real?.()
    },
    attach: close => {
      real = close
      if (isClosing) close()
    }
  }
}

/** A try that someone cancelled: not a failure of the call, nothing tracked. */
const CANCELLED: Result<CallError> = { ok: false, error: 'frame_failed' }

type GetSession = FrameJoinDeps['getSession']

/** The try is on its way, until its session starts. */
const opening = (
  current: Attempt | null,
  getSession: GetSession
): Attempt | null =>
  current && getSession()?.closeFrame !== current.close ? current : null

const frameState = (
  attempt: Attempt | null,
  getSession: GetSession
): FrameState => {
  if (attempt) return 'opening'
  return getSession()?.closeFrame ? 'in' : 'none'
}

const frameRoomId = (
  attempt: Attempt | null,
  getSession: GetSession
): string | null => {
  if (attempt) return attempt.roomId
  const session = getSession()
  return session?.closeFrame ? session.roomId : null
}

/** Ends the try for good: the frame is closed, the waiting join is released. */
const cancelAttempt = (attempt: Attempt): void => {
  attempt.cancel()
  attempt.settle('cancelled')
  attempt.close()
}

type FrameJoinDeps = Parameters<typeof makeFrameJoin>[0]

/** What a try needs beyond the deps: its own bookkeeping in `makeFrameJoin`. */
interface JoinContext {
  deps: FrameJoinDeps
  /** The try is over without a session: forgets it and tells the screens. */
  end: (attempt: Attempt) => void
  /** The session starts: the try is no longer "opening", nobody is told. */
  release: () => void
}

type ServerResult =
  | { ok: true; focusUrl: string; url: string; token: string }
  | { ok: false; error: CallError }

const fetchServer = async (
  calls: FrameJoinDeps['calls'],
  roomId: string
): Promise<ServerResult> => {
  const focusUrl = await calls.fetchFocusUrl()
  if (!focusUrl) return { ok: false, error: 'no_focus' }
  const server = await calls.fetchCallServer(roomId, focusUrl)
  if (!server.ok) return { ok: false, error: server.error }
  return { ok: true, focusUrl, ...server.server }
}

/** The frame going away ends the call once it started, fails the try before. */
const frameGone = (deps: FrameJoinDeps, attempt: Attempt): void => {
  attempt.markGone()
  if (deps.getSession()?.closeFrame === attempt.close) void deps.leave()
  else attempt.settle('failed')
}

/**
 * Asks the frame to open; hands its close to the try, or fails the try. A
 * rejected open fails the try too: nobody waits on this promise.
 */
const openFrame = (
  deps: FrameJoinDeps,
  frame: CallFrame,
  attempt: Attempt,
  options: Parameters<CallFrame['open']>[0]
): void => {
  const gone = (): void => {
    frameGone(deps, attempt)
  }
  frame
    .open(options, {
      onJoined: () => {
        attempt.settle('joined')
      },
      onLeft: gone,
      onError: gone
    })
    .then(opened => {
      if (opened.ok) attempt.attach(opened.close)
      else attempt.settle('failed')
      return undefined
    })
    .catch(() => {
      attempt.settle('failed')
    })
}

/** Opens the frame and waits for the user to be in, no longer than the delay. */
const waitForJoined = async (
  deps: FrameJoinDeps,
  frame: CallFrame,
  attempt: Attempt,
  options: Parameters<CallFrame['open']>[0]
): Promise<Outcome> => {
  const timer = setTimeout(() => {
    attempt.settle('failed')
  }, deps.timeoutMs)
  // Cancelled before the frame answers: `attach` closes it when it has
  openFrame(deps, frame, attempt, options)
  const outcome = await attempt.outcome
  clearTimeout(timer)
  return outcome
}

/** The try fails after the frame was asked: closes it, forgets the try. */
const abort = (
  ctx: JoinContext,
  attempt: Attempt,
  error: CallError
): Result<CallError> => {
  attempt.close()
  ctx.end(attempt)
  return ctx.deps.fail(attempt.roomId, error)
}

interface JoinRequest {
  choice: CallChoice
  isDirect: boolean
  threadRoot?: string
  meetUrl: string
}

/** The frame has the user in: announces them to the call. */
const announce = async (
  ctx: JoinContext,
  attempt: Attempt,
  server: { focusUrl: string; token: string },
  request: JoinRequest
): Promise<Result<CallError>> => {
  const announced = await ctx.deps.announceJoin({
    roomId: attempt.roomId,
    focusUrl: server.focusUrl,
    token: server.token,
    choice: request.choice,
    isDirect: request.isDirect,
    encrypted: false,
    threadRoot: request.threadRoot,
    closeFrame: attempt.close,
    isCancelled: attempt.isCancelled
  })
  if (!announced.ok) {
    // Cancelled: the announcement undid itself, the call on screen is not ours
    return attempt.isCancelled()
      ? CANCELLED
      : abort(ctx, attempt, announced.error)
  }
  // The session of the frame is there: the state is `in` from now on
  ctx.release()
  if (attempt.isGone()) {
    // The frame left while the user was being announced: hang up what started
    await ctx.deps.leave()
    return ctx.deps.fail(attempt.roomId, 'frame_failed')
  }
  return announced
}

/** The steps of one try: server, frame, announce. */
const runJoin = async (
  ctx: JoinContext,
  frame: CallFrame,
  attempt: Attempt,
  request: JoinRequest
): Promise<Result<CallError>> => {
  const { deps } = ctx
  const server = await fetchServer(deps.calls, attempt.roomId)
  if (attempt.isCancelled()) return CANCELLED
  if (!server.ok) {
    ctx.end(attempt)
    return deps.fail(attempt.roomId, server.error)
  }
  const outcome = await waitForJoined(deps, frame, attempt, {
    roomId: attempt.roomId,
    server: { url: server.url, token: server.token },
    meetUrl: request.meetUrl,
    withCamera: request.choice.withCamera,
    withMicrophone: request.choice.withMicrophone
  })
  if (outcome === 'cancelled') return CANCELLED
  if (outcome === 'failed') return abort(ctx, attempt, 'frame_failed')
  return announce(ctx, attempt, server, request)
}

/**
 * The call drawn by the page of Meet in a frame (D657): the join through a
 * frame, apart from the controls of the call. The state of the call stays
 * there (`getSession`, `announceJoin`, `leave`); this keeps the try that is
 * opening, so that leaving or joining another room cancels it.
 */
export function makeFrameJoin(deps: {
  calls: Pick<Calls, 'fetchFocusUrl' | 'fetchCallServer'>
  getSession: () => {
    roomId: string
    closeFrame: (() => void) | null
  } | null
  notify: () => void
  fail: (roomId: string, error: CallError) => Result<CallError>
  announceJoin: (call: FrameAnnounce) => Promise<Result<CallError>>
  /** Hangs the call up, as the frame going away does. */
  leave: () => Promise<void>
  /** The frame and where it goes; `join` is only called with both. */
  frame?: CallFrame
  meetUrl?: string
  timeoutMs: number
}): {
  join: (
    roomId: string,
    choice: CallChoice,
    isDirect: boolean,
    threadRoot?: string
  ) => Promise<Result<CallError>>
  /** Ends the try that is opening, if any; the frame is closed. */
  cancel: () => void
  state: () => FrameState
  roomId: () => string | null
} {
  const { getSession, notify } = deps
  let current: Attempt | null = null

  const ctx: JoinContext = {
    deps,
    end: attempt => {
      if (current !== attempt) return
      current = null
      notify()
    },
    release: () => {
      current = null
    }
  }

  const join = (
    roomId: string,
    choice: CallChoice,
    isDirect: boolean,
    threadRoot?: string
  ): Promise<Result<CallError>> => {
    const { frame, meetUrl } = deps
    if (!frame || !meetUrl)
      return Promise.resolve(deps.fail(roomId, 'frame_failed'))
    const attempt = newAttempt(roomId)
    current = attempt
    notify()
    return runJoin(ctx, frame, attempt, {
      choice,
      isDirect,
      threadRoot,
      meetUrl
    })
  }

  return {
    join,
    cancel: () => {
      const attempt = current
      if (!attempt) return
      current = null
      cancelAttempt(attempt)
      notify()
    },
    state: () => frameState(opening(current, getSession), getSession),
    roomId: () => frameRoomId(opening(current, getSession), getSession)
  }
}
