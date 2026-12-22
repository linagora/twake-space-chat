import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { ignoreExpected } from '@/domain/expected'
import { isRecord } from '@/domain/json'

const FEATURES_TIMEOUT_MS = 3000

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
      if (!response.ok) return false
      const body: unknown = await response.json()
      return isRecord(body) && body.scribe === true
    } catch (error) {
      ignoreExpected(error, 'offline or timed out: off until the next start')
      return false
    }
  }
}
