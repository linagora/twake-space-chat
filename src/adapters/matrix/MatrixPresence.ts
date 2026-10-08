import { MatrixError, Method, type MatrixClient } from 'matrix-js-sdk'

import { wait } from '@/adapters/http'
import {
  type Presence,
  type PresenceState,
  type SaveStatusError,
  type StatusListener
} from '@/application/ports/Presence'
import { type Result } from '@/domain/result'

import { matrixRetryAfterMs } from './retryAfter'

// Sliding sync carries no presence: a second /sync, with no room and no
// account data, brings the presence events only (D54)
const PRESENCE_FILTER = JSON.stringify({
  room: { rooms: [] },
  account_data: { not_types: ['*'] },
  presence: {}
})
const LONG_POLL_MS = 30_000
const RETRY_MS = 5_000
const MAX_RETRY_WAIT_MS = 10_000

interface PresenceSyncResponse {
  next_batch: string
  presence?: {
    events?: {
      sender?: string
      content?: {
        status_msg?: unknown
        presence?: unknown
        currently_active?: unknown
        last_active_ago?: unknown
      }
    }[]
  }
}

// `last_active_ago` is relative to the answer: fixed to a date on receipt
function toPresenceState(content: {
  presence?: unknown
  currently_active?: unknown
  last_active_ago?: unknown
}): PresenceState {
  return {
    isOnline:
      content.presence === 'online' || content.currently_active === true,
    lastActiveAt:
      typeof content.last_active_ago === 'number'
        ? Date.now() - content.last_active_ago
        : null
  }
}

/**
 * The status of D54 is the `status_msg` of Matrix presence
 * (`GET/PUT /presence/{userId}/status`), as Element and Tchap show it.
 */
export class MatrixPresence implements Presence {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  readonly #listeners = new Set<StatusListener>()
  #abort: AbortController | null = null

  // The page pauses it while hidden (`pausedWhileHidden`): it may run in the
  // shared worker of the tabs, which sees no page
  subscribe(listener: StatusListener): () => void {
    this.#listeners.add(listener)
    if (this.#listeners.size === 1) {
      this.#abort = new AbortController()
      void this.#run(this.#abort.signal)
    }
    return () => {
      this.#listeners.delete(listener)
      if (this.#listeners.size === 0) {
        this.#abort?.abort()
        this.#abort = null
      }
    }
  }

  async #run(signal: AbortSignal): Promise<void> {
    let since: string | undefined
    const isAborted = (): boolean => signal.aborted
    while (!isAborted()) {
      try {
        const response =
          await this.#client.http.authedRequest<PresenceSyncResponse>(
            Method.Get,
            '/sync',
            {
              filter: PRESENCE_FILTER,
              timeout: String(since ? LONG_POLL_MS : 0),
              ...(since ? { since } : {})
            },
            undefined,
            { abortSignal: signal, localTimeoutMs: LONG_POLL_MS + 10_000 }
          )
        since = response.next_batch
        for (const event of response.presence?.events ?? []) {
          const status = event.content?.status_msg
          if (event.sender === undefined) continue
          for (const listener of this.#listeners) {
            listener(
              event.sender,
              typeof status === 'string' && status.trim() !== ''
                ? status
                : null,
              toPresenceState(event.content ?? {})
            )
          }
        }
      } catch {
        if (isAborted()) return
        await wait(RETRY_MS)
      }
    }
  }

  async fetchStatus(userId: string): Promise<string | null> {
    try {
      const { status_msg: status } = await this.#client.getPresence(userId)
      return typeof status === 'string' && status.trim() !== '' ? status : null
    } catch {
      // Presence off on the server, or a person it does not share: no status
      return null
    }
  }

  async fetchPresence(userId: string): Promise<PresenceState | null> {
    try {
      return toPresenceState(await this.#client.getPresence(userId))
    } catch {
      return null
    }
  }

  async saveStatus(text: string | null): Promise<Result<SaveStatusError>> {
    const send = (): Promise<unknown> =>
      // The user is here as they write it; an empty status_msg clears it
      this.#client.setPresence({ presence: 'online', status_msg: text ?? '' })
    try {
      try {
        await send()
      } catch (error) {
        // rc_presence of Synapse: wait what it asks, then try once more
        if (
          !(error instanceof MatrixError) ||
          error.errcode !== 'M_LIMIT_EXCEEDED'
        )
          throw error
        await wait(
          Math.min(matrixRetryAfterMs(error) ?? 1000, MAX_RETRY_WAIT_MS)
        )
        await send()
      }
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }
}
