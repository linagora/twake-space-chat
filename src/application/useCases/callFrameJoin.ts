import { type CallFrame } from '@/application/ports/CallFrame'
import { type Calls } from '@/application/ports/Calls'
import {
  type CallChoice,
  type CallError,
  type CallJoinResult
} from '@/domain/call'
import { type Result } from '@/domain/result'

import {
  type Attempt,
  type Outcome,
  cancelAttempt,
  firstVerdict,
  makeJoinGate,
  newAttempt
} from './callFrameAttempt'

export type FrameState = 'none' | 'opening' | 'in'

export interface FrameAnnounce {
  roomId: string
  focusUrl: string
  token: string
  choice: CallChoice
  isDirect: boolean
  encrypted: boolean
  threadRoot?: string
  closeFrame: () => void
  isCancelled: () => boolean
  isStale: () => boolean
}

const CANCELLED: Result<CallError> = { ok: false, error: 'frame_failed' }

type GetSession = FrameJoinDeps['getSession']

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

type FrameJoinDeps = Parameters<typeof makeFrameJoin>[0]

interface JoinContext {
  deps: FrameJoinDeps
  end: (attempt: Attempt) => void
  release: () => void
}

type ServerResult =
  | { ok: true; focusUrl: string; url: string; token: string }
  | { ok: false; error: CallError; status?: number }

export const fetchServer = async (
  calls: FrameJoinDeps['calls'],
  roomId: string
): Promise<ServerResult> => {
  const focusUrl = await calls.fetchFocusUrl()
  if (!focusUrl) return { ok: false, error: 'no_focus' }
  const server = await calls.fetchCallServer(roomId, focusUrl)
  if (!server.ok) {
    return { ok: false, error: server.error, status: server.status }
  }
  return { ok: true, focusUrl, ...server.server }
}

const frameGone = (deps: FrameJoinDeps, attempt: Attempt): void => {
  attempt.markGone()
  if (deps.getSession()?.closeFrame === attempt.close) void deps.leave()
  else attempt.settle('failed')
}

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

const waitForJoined = async (
  deps: FrameJoinDeps,
  frame: CallFrame,
  attempt: Attempt,
  options: Parameters<CallFrame['open']>[0]
): Promise<Outcome> => {
  const timer = setTimeout(() => {
    attempt.settle('failed')
  }, deps.timeoutMs)
  openFrame(deps, frame, attempt, options)
  const outcome = await attempt.outcome
  clearTimeout(timer)
  return outcome
}

const abort = (
  ctx: JoinContext,
  attempt: Attempt,
  error: CallError
): Result<CallError> => {
  attempt.close()
  ctx.end(attempt)
  return ctx.deps.fail(attempt.roomId, error)
}

type JoinArgs = readonly [
  roomId: string,
  choice: CallChoice,
  isDirect: boolean,
  input: unknown,
  threadRoot?: string,
  ...rest: unknown[]
]

interface JoinRequest {
  choice: CallChoice
  isDirect: boolean
  threadRoot?: string
  meetUrl: string
}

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
    isCancelled: attempt.isCancelled,
    isStale: () => attempt.isCancelled() || attempt.isGone()
  })
  if (!announced.ok) {
    return attempt.isCancelled()
      ? CANCELLED
      : abort(ctx, attempt, announced.error)
  }
  ctx.release()
  if (attempt.isGone()) {
    await ctx.deps.leave()
    return ctx.deps.fail(attempt.roomId, 'frame_failed')
  }
  return announced
}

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
    return deps.fail(attempt.roomId, server.error, server.status)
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

export function makeFrameJoin(deps: {
  calls: Pick<Calls, 'fetchFocusUrl' | 'fetchCallServer'>
  nativeRooms?: ((roomId: string) => Promise<boolean>)[]
  getSession: () => {
    roomId: string
    closeFrame: (() => void) | null
  } | null
  notify: () => void
  fail: (roomId: string, error: CallError, status?: number) => CallJoinResult
  announceJoin: (call: FrameAnnounce) => Promise<Result<CallError>>
  leave: () => Promise<void>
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
  tryJoin: (args: JoinArgs) => Promise<Result<CallError> | null>
  dedupe: (
    roomId: string,
    start: () => Promise<Result<CallError>>
  ) => Promise<Result<CallError>>
  cancel: (keepRoomId?: string) => void
  state: () => FrameState
  roomId: () => string | null
} {
  const { getSession, notify } = deps
  let current: Attempt | null = null
  const gate = makeJoinGate()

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

  const tryJoin = async (args: JoinArgs): Promise<Result<CallError> | null> => {
    const [roomId, choice, isDirect, , threadRoot] = args
    if (!deps.frame || !deps.meetUrl) return null
    const stamp = gate.stamp()
    const verdict = await firstVerdict(
      deps.nativeRooms,
      roomId,
      () => gate.stamp() === stamp
    )
    if (verdict === 'stale') return CANCELLED
    if (verdict === 'native') return null
    return join(roomId, choice, isDirect, threadRoot)
  }

  return {
    join,
    tryJoin,
    dedupe: gate.dedupe,
    cancel: keepRoomId => {
      gate.bump(keepRoomId)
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
