import { type LastRequests } from '@/application/ports/LastRequests'
import { ignoreExpected } from '@/domain/expected'
import { randomId } from '@/domain/randomId'
import { type Result } from '@/domain/result'

import { type MatrixCredentials } from './matrixLogin'

export class HttpLastRequests implements LastRequests {
  readonly #roomsUrl: string
  readonly #authorization: string

  constructor({
    homeserverUrl,
    accessToken
  }: Pick<MatrixCredentials, 'homeserverUrl' | 'accessToken'>) {
    this.#roomsUrl = `${homeserverUrl.replace(/\/+$/, '')}/_matrix/client/v3/rooms`
    this.#authorization = `Bearer ${accessToken}`
  }

  saveRedaction(
    roomId: string,
    eventId: string,
    reason?: string
  ): Promise<Result<'request_failed'>> {
    const action = `redact/${encodeURIComponent(eventId)}/${randomId()}`
    return this.#ask('PUT', roomId, action, { reason })
  }

  saveLeave(roomId: string): Promise<Result<'request_failed'>> {
    return this.#ask('POST', roomId, 'leave', {})
  }

  async #ask(
    method: 'PUT' | 'POST',
    roomId: string,
    action: string,
    body: Record<string, unknown>
  ): Promise<Result<'request_failed'>> {
    try {
      const { ok } = await fetch(
        `${this.#roomsUrl}/${encodeURIComponent(roomId)}/${action}`,
        {
          method,
          headers: {
            authorization: this.#authorization,
            'content-type': 'application/json'
          },
          body: JSON.stringify(body),
          keepalive: true
        }
      )
      return ok ? { ok } : { ok, error: 'request_failed' }
    } catch (error) {
      ignoreExpected(error, 'no network, or the page is gone before the answer')
      return { ok: false, error: 'request_failed' }
    }
  }
}
