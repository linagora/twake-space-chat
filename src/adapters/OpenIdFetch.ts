import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { type OpenIdToken } from '@/application/ports/OpenId'

// A new token a minute before the homeserver says this one expires
const TOKEN_MARGIN_MS = 60_000

/**
 * Requests to a Twake service that takes a Matrix OpenID token, never the
 * access token, and the name of the homeserver that issued it. The token is
 * asked once and kept until it is about to expire; a 401 asks a new one and
 * tries once more.
 */
export class OpenIdFetch {
  readonly #requestOpenIdToken: () => Promise<OpenIdToken>
  #token: { promise: Promise<OpenIdToken>; expiresAt: number } | null = null

  constructor(requestOpenIdToken: () => Promise<OpenIdToken>) {
    this.#requestOpenIdToken = requestOpenIdToken
  }

  /** A JSON body is sent with its content type. Throws as `fetch` does. */
  async fetch(
    url: string,
    {
      method = 'GET',
      body,
      timeoutMs = REQUEST_TIMEOUT_MS,
      keepalive = false
    }: {
      method?: 'GET' | 'POST' | 'PUT'
      body?: unknown
      timeoutMs?: number
      /** The page may close: the browser finishes the request alone (64 kB). */
      keepalive?: boolean
    } = {}
  ): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      const asked = this.#openIdToken()
      const entry = this.#token
      const token = await asked
      const response = await fetch(url, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          authorization: `Bearer ${token.access_token}`,
          'x-matrix-server-name': token.matrix_server_name
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        keepalive,
        signal: AbortSignal.timeout(timeoutMs)
      })
      if (attempt > 0 || response.status !== 401) return response
      // Another request may have asked a new token already
      if (this.#token === entry) this.#token = null
    }
  }

  #openIdToken(): Promise<OpenIdToken> {
    if (this.#token && Date.now() < this.#token.expiresAt)
      return this.#token.promise
    const entry = {
      promise: this.#requestOpenIdToken(),
      expiresAt: Number.POSITIVE_INFINITY
    }
    this.#token = entry
    entry.promise = entry.promise
      .then(token => {
        entry.expiresAt = Date.now() + token.expires_in * 1000 - TOKEN_MARGIN_MS
        return token
      })
      .catch((error: unknown) => {
        if (this.#token === entry) this.#token = null
        throw error
      })
    return entry.promise
  }
}
