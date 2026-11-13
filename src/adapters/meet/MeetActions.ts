import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import {
  type MeetCall,
  type MeetingActions
} from '@/application/ports/MeetingActions'
import { type MeetActionError } from '@/domain/call'
import { isRecord, readText } from '@/domain/json'
import { type Result } from '@/domain/result'

/** The claims of a JWT, read without checking it: the token comes from ToM. */
function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const [, payload = ''] = token.split('.')
    const parsed: unknown = JSON.parse(
      atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    )
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/** The Meet room a LiveKit token is for (`video.room`), or null. */
export function meetRoomOf(token: string): string | null {
  const video = decodeJwtPayload(token).video
  return isRecord(video) ? readText(video, 'room') : null
}

/** Meet from v1.27 reads the token under this scheme; before, as a bearer. */
const LIVEKIT_SCHEME = 'X-LiveKit-Token'
const BEARER_SCHEME = 'Bearer'

const isRefusal = (status: number): boolean => status === 401 || status === 403

/**
 * The actions of Meet in a call, through its API (D30): the routes of Meet
 * that take the LiveKit token of the call (D665: `X-LiveKit-Token`, then
 * `Bearer` for a Meet before v1.27, remembered). Meet knows the
 * participant by it, so recording, transcription and moderation follow its
 * rules without a Meet session.
 */
export class MeetActions implements MeetingActions {
  readonly #baseUrl: string
  #scheme = LIVEKIT_SCHEME

  constructor(baseUrl: string) {
    this.#baseUrl = baseUrl.replace(/\/+$/, '')
  }

  isExpired(call: MeetCall): boolean {
    const expiry = decodeJwtPayload(call.token).exp
    // A margin for the request to reach Meet; no date, no guess
    return typeof expiry === 'number' && expiry * 1000 < Date.now() + 30_000
  }

  isSameCall(call: MeetCall, other: MeetCall): boolean {
    const roomId = meetRoomOf(call.token)
    return roomId !== null && roomId === meetRoomOf(other.token)
  }

  startRecording(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#startRecording(call, 'screen_recording')
  }

  stopRecording(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#stopRecording(call)
  }

  startSubtitles(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#post(call, 'start-subtitle')
  }

  /**
   * The transcription of Meet is a recording in its own mode, from v1.25 on
   * (D572): one at a time in a room, the same route to stop it.
   */
  startTranscription(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#startRecording(call, 'transcript')
  }

  stopTranscription(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#stopRecording(call)
  }

  setHandRaised(
    call: MeetCall,
    isRaised: boolean
  ): Promise<Result<MeetActionError>> {
    return this.#post(call, 'toggle-hand', { raised: isRaised })
  }

  /** A recording runs already (409): the call server shows which. */
  #startRecording(
    call: MeetCall,
    mode: 'screen_recording' | 'transcript'
  ): Promise<Result<MeetActionError>> {
    return this.#post(call, 'start-recording', { mode }, [409])
  }

  /**
   * None runs any more (404): LiveKit says so only when its egress ends, so
   * the button can still offer to stop what Meet already stopped.
   */
  #stopRecording(call: MeetCall): Promise<Result<MeetActionError>> {
    return this.#post(call, 'stop-recording', {}, [404])
  }

  async #post(
    call: MeetCall,
    action: string,
    body: Record<string, unknown> = {},
    alreadyDone: readonly number[] = []
  ): Promise<Result<MeetActionError>> {
    const roomId = meetRoomOf(call.token)
    if (!roomId) return { ok: false, error: 'meet_failed' }
    const url = `${this.#baseUrl}/api/v1.0/rooms/${encodeURIComponent(roomId)}/${action}/`
    const send = (scheme: string): Promise<Response> =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `${scheme} ${call.token}`
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    try {
      let scheme = this.#scheme
      let response = await send(scheme)
      if (scheme === LIVEKIT_SCHEME && isRefusal(response.status)) {
        scheme = BEARER_SCHEME
        response = await send(scheme)
      }
      if (response.ok || alreadyDone.includes(response.status)) {
        this.#scheme = scheme
        return { ok: true }
      }
      return {
        ok: false,
        error: isRefusal(response.status) ? 'meet_forbidden' : 'meet_failed'
      }
    } catch {
      return { ok: false, error: 'meet_failed' }
    }
  }
}
