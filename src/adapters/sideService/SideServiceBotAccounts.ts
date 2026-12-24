import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { type BotAccounts } from '@/application/ports/BotAccounts'
import {
  type BotAccount,
  type BotCredentials,
  type BotError,
  type BotOutcome,
  isBotSuspendedReason
} from '@/domain/botAccount'
import { expected, ignoreExpected } from '@/domain/expected'
import { isRecord, readText } from '@/domain/json'

const QUOTA_ERRCODE = 'APP.TWAKE.BOT_QUOTA'
const NOT_READY_ERRCODE = 'APP.TWAKE.BOT_IDENTITY_NOT_READY'

const SUSPENDED_ERRCODE = 'APP.TWAKE.BOT_SUSPENDED'

const FAILED = { ok: false, error: 'request_failed' } as const

type Answer = { ok: true; body: unknown } | { ok: false; error: BotError }

function textPair<A extends string, B extends string>(
  value: unknown,
  first: A,
  second: B
): Record<A | B, string> | null {
  if (!isRecord(value)) return null
  const one = readText(value, first)
  const two = readText(value, second)
  return one && two
    ? ({ [first]: one, [second]: two } as Record<A | B, string>)
    : null
}

const credentialsOf = (value: unknown): BotCredentials | null =>
  textPair(value, 'accessToken', 'deviceId')

function botOf(value: unknown): BotAccount | null {
  const bot = textPair(value, 'userId', 'name')
  if (!bot || !isRecord(value) || value.status !== 'suspended') return bot
  const { suspendedReason } = value
  return {
    ...bot,
    status: 'suspended',
    ...(isBotSuspendedReason(suspendedReason) && { suspendedReason })
  }
}

function errorOf(status: number, body: unknown): BotError {
  if (status === 404) return 'not_found'
  if (status === 429) return 'rate_limited'
  if (status === 409) {
    const errcode = isRecord(body) ? body.errcode : undefined
    if (errcode === NOT_READY_ERRCODE) return 'identity_not_ready'
    if (errcode === SUSPENDED_ERRCODE) return 'suspended'
    if (errcode === QUOTA_ERRCODE) return 'quota_reached'
    if (errcode === 'M_USER_IN_USE') return 'slug_taken'
  }
  return 'request_failed'
}

export class SideServiceBotAccounts implements BotAccounts {
  readonly #url: string
  readonly #getAuthorization: () => Promise<string | null>

  constructor(baseUrl: string, getAuthorization: () => Promise<string | null>) {
    this.#url = `${baseUrl}/bots`
    this.#getAuthorization = getAuthorization
  }

  async fetchBots(): Promise<BotOutcome<{ bots: BotAccount[] }>> {
    const answer = await this.#send('GET', '')
    if (!answer.ok) {
      return answer.error === 'not_found'
        ? { ok: false, error: 'unsupported' }
        : answer
    }
    if (!Array.isArray(answer.body)) return FAILED
    const bots = answer.body
      .map(botOf)
      .filter((bot): bot is BotAccount => bot !== null)
    return { ok: true, bots }
  }

  async createBot(input: {
    slug: string
    name: string
  }): Promise<BotOutcome<{ userId: string; supervision: BotCredentials }>> {
    const answer = await this.#send('POST', '', input)
    if (!answer.ok) return answer
    const body = answer.body
    const userId = isRecord(body) ? readText(body, 'userId') : null
    const supervision = isRecord(body) ? credentialsOf(body.supervision) : null
    return userId && supervision ? { ok: true, userId, supervision } : FAILED
  }

  async renameBot(userId: string, name: string): Promise<BotOutcome> {
    return done(
      await this.#send('PUT', `/${encodeURIComponent(userId)}/name`, { name })
    )
  }

  async issueAgentToken(
    userId: string,
    options: { identityReady?: boolean } = {}
  ): Promise<BotOutcome<BotCredentials>> {
    const answer = await this.#send(
      'POST',
      `/${encodeURIComponent(userId)}/agent`,
      { identityReady: options.identityReady ?? true }
    )
    if (!answer.ok) return answer
    const credentials = credentialsOf(answer.body)
    return credentials ? { ok: true, ...credentials } : FAILED
  }

  async superviseBot(userId: string): Promise<BotOutcome<BotCredentials>> {
    const answer = await this.#send(
      'POST',
      `/${encodeURIComponent(userId)}/supervision`
    )
    if (!answer.ok) return answer
    const credentials = credentialsOf(answer.body)
    return credentials ? { ok: true, ...credentials } : FAILED
  }

  async suspendBot(userId: string): Promise<BotOutcome> {
    return done(
      await this.#send('DELETE', `/${encodeURIComponent(userId)}/agent`)
    )
  }

  async removeBot(userId: string): Promise<BotOutcome> {
    return done(await this.#send('DELETE', `/${encodeURIComponent(userId)}`))
  }

  async #send(method: string, path: string, body?: unknown): Promise<Answer> {
    try {
      const authorization = await this.#getAuthorization()
      if (!authorization) return { ok: false, error: 'signin_required' }
      const response = await fetch(`${this.#url}${path}`, {
        method,
        headers: {
          authorization,
          ...(body !== undefined && { 'content-type': 'application/json' })
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      }).catch(async (error: unknown) => {
        // A missing route has no CORS headers, so its 404 is unreadable.
        const listing = method === 'GET' && error instanceof TypeError
        if (listing && (await this.#isReachable())) return null
        throw error
      })
      if (!response) return { ok: false, error: 'unsupported' }
      const parsed: unknown = await response
        .json()
        .catch(expected('a 204 or an error page has no JSON body'))
      return response.ok
        ? { ok: true, body: parsed }
        : { ok: false, error: errorOf(response.status, parsed) }
    } catch (error) {
      ignoreExpected(
        error,
        'the network failed: the caller says request_failed'
      )
      return FAILED
    }
  }

  async #isReachable(): Promise<boolean> {
    const opaque = await fetch(this.#url, {
      mode: 'no-cors',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    }).catch(expected('the server is out of reach: request_failed'))
    return opaque !== undefined
  }
}

function done(answer: Answer): BotOutcome {
  return answer.ok ? { ok: true } : answer
}
