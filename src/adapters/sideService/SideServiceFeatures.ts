import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { isRecord } from '@/domain/json'

// The start of the account waits for it: the token and the answer together
const FEATURES_TIMEOUT_MS = 3000

/**
 * What the side service offers the user: `{ scribe }`, the Scribe of their
 * plan on SaaS, on for everyone on-prem.
 */
export class SideServiceFeatures {
  readonly #url: string
  readonly #openId: OpenIdFetch
  readonly #timeoutMs: number

  constructor(
    baseUrl: string,
    openId: OpenIdFetch,
    timeoutMs = FEATURES_TIMEOUT_MS
  ) {
    this.#url = `${baseUrl}/features`
    this.#openId = openId
    this.#timeoutMs = timeoutMs
  }

  /**
   * Off on an error, an answer it cannot read or after the timeout: the
   * Scribe is a paid feature. On when the side service has no such route
   * (404), a release that gives the Scribe to everyone.
   */
  async isScribeOffered(): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<boolean>(resolve => {
      timer = setTimeout(() => {
        resolve(false)
      }, this.#timeoutMs)
    })
    try {
      return await Promise.race([this.#ask(), late])
    } finally {
      clearTimeout(timer)
    }
  }

  async #ask(): Promise<boolean> {
    try {
      const response = await this.#openId.fetch(this.#url, {
        timeoutMs: this.#timeoutMs
      })
      if (response.status === 404) return true
      if (!response.ok) return false
      const body: unknown = await response.json()
      return isRecord(body) && body.scribe === true
      // eslint-disable-next-line no-restricted-syntax -- expected: offline or timed out: off until the next start
    } catch {
      return false
    }
  }
}
