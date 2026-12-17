import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { type OpenIdToken } from '@/application/ports/OpenId'

const TOKEN_MARGIN_MS = 60_000

export class OpenIdFetch {
  readonly #requestOpenIdToken: () => Promise<OpenIdToken>
  #token: { promise: Promise<OpenIdToken>; expiresAt: number } | null = null

  constructor(requestOpenIdToken: () => Promise<OpenIdToken>) {
    this.#requestOpenIdToken = requestOpenIdToken
  }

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
