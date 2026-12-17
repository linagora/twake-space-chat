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

/** The errcode of a 409 that says the owner has all the bots they may have. */
const QUOTA_ERRCODE = 'APP.TWAKE.BOT_QUOTA'
/** The errcode of a 409 on a token: the bot has no encryption set up yet. */
const NOT_READY_ERRCODE = 'APP.TWAKE.BOT_IDENTITY_NOT_READY'

/** The errcode of a 409 on a token: the bot drifted and is suspended. */
const SUSPENDED_ERRCODE = 'APP.TWAKE.BOT_SUSPENDED'

const FAILED = { ok: false, error: 'request_failed' } as const

type Answer = { ok: true; body: unknown } | { ok: false; error: BotError }

/** An object with these two fields as non-empty text, or null. */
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

/** `status` and the reason count only for a suspended bot; any other is active. */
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
    // Any other 409 is not a slug taken: only Synapse says so
    if (errcode === 'M_USER_IN_USE') return 'slug_taken'
  }
  return 'request_failed'
}

/**
 * The bot accounts of the user at the side service (D946): `/bots`, with the
 * `Authorization` header of the Twake SSO, which is how the service knows the
 * owner (never the OpenID token of Matrix). A call never throws and is never
 * tried again by itself. Neither the tokens nor the names are logged.
 */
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
      // A deployment without bots answers the list with a 404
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
      })
      // A 204 has no body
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
}

function done(answer: Answer): BotOutcome {
  return answer.ok ? { ok: true } : answer
}
