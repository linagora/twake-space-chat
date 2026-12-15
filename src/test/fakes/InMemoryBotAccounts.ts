import { type BotAccounts } from '@/application/ports/BotAccounts'
import {
  BOT_QUOTA,
  type BotAccount,
  type BotSuspendedReason,
  type BotCredentials,
  type BotError,
  type BotOutcome
} from '@/domain/botAccount'

interface Options {
  bots?: BotAccount[]
  /** False: a deployment without bots, every call answers `unsupported`. */
  isSupported?: boolean
  /** The localpart of the owner, in `@bot.<owner>.<slug>`. */
  owner?: string
  server?: string
  quota?: number
}

/** The side service for the bot accounts of one owner, kept in memory. */
export class InMemoryBotAccounts implements BotAccounts {
  readonly #bots: BotAccount[]
  readonly #isSupported: boolean
  readonly #owner: string
  readonly #server: string
  readonly #quota: number
  #issued = 0
  #next: BotError | null = null
  readonly #notReady = new Set<string>()

  constructor({
    bots = [],
    isSupported = true,
    owner = 'alice',
    server = 'localhost',
    quota = BOT_QUOTA
  }: Options = {}) {
    this.#bots = bots.map(bot => ({ ...bot }))
    this.#isSupported = isSupported
    this.#owner = owner
    this.#server = server
    this.#quota = quota
  }

  /** The next call answers this error, whatever it asks (tests only). */
  failNext(error: BotError): void {
    this.#next = error
  }

  /** The side service suspended this bot, as its devices or keys changed. */
  suspendBecause(userId: string, reason: BotSuspendedReason): void {
    const bot = this.#bots.find(candidate => candidate.userId === userId)
    if (bot)
      Object.assign(bot, { status: 'suspended', suspendedReason: reason })
  }

  /** The backup or the master key of this bot is missing (tests only). */
  breakIdentity(userId: string): void {
    this.#notReady.add(userId)
  }

  fetchBots(): Promise<BotOutcome<{ bots: BotAccount[] }>> {
    return Promise.resolve(
      this.#refused() ?? { ok: true, bots: this.#bots.map(bot => ({ ...bot })) }
    )
  }

  createBot(input: {
    slug: string
    name: string
  }): Promise<BotOutcome<{ userId: string; supervision: BotCredentials }>> {
    const refused = this.#refused()
    if (refused) return Promise.resolve(refused)
    const userId = `@bot.${this.#owner}.${input.slug}:${this.#server}`
    if (this.#bots.some(bot => bot.userId === userId)) {
      return Promise.resolve({ ok: false, error: 'slug_taken' })
    }
    if (this.#bots.length >= this.#quota) {
      return Promise.resolve({ ok: false, error: 'quota_reached' })
    }
    this.#bots.push({ userId, name: input.name })
    return Promise.resolve({
      ok: true,
      userId,
      supervision: {
        accessToken: `supervision-${input.slug}`,
        deviceId: 'SUPERVISION'
      }
    })
  }

  renameBot(userId: string, name: string): Promise<BotOutcome> {
    const refused = this.#refused()
    if (refused) return Promise.resolve(refused)
    const bot = this.#bots.find(candidate => candidate.userId === userId)
    if (!bot) return Promise.resolve({ ok: false, error: 'not_found' })
    bot.name = name
    return Promise.resolve({ ok: true })
  }

  issueAgentToken(userId: string): Promise<BotOutcome<BotCredentials>> {
    const refused = this.#refused() ?? this.#missing(userId)
    if (refused) return Promise.resolve(refused)
    if (this.#notReady.has(userId)) {
      return Promise.resolve({ ok: false, error: 'identity_not_ready' })
    }
    // A new token reactivates a bot the side service suspended
    const bot = this.#bots.find(candidate => candidate.userId === userId)
    if (bot) {
      delete bot.status
      delete bot.suspendedReason
    }
    this.#issued += 1
    return Promise.resolve({
      ok: true,
      accessToken: `agent-token-${String(this.#issued)}`,
      deviceId: 'AGENT'
    })
  }

  suspendBot(userId: string): Promise<BotOutcome> {
    return Promise.resolve(
      this.#refused() ?? this.#missing(userId) ?? { ok: true }
    )
  }

  removeBot(userId: string): Promise<BotOutcome> {
    const refused = this.#refused() ?? this.#missing(userId)
    if (refused) return Promise.resolve(refused)
    this.#bots.splice(
      this.#bots.findIndex(bot => bot.userId === userId),
      1
    )
    return Promise.resolve({ ok: true })
  }

  #missing(userId: string): { ok: false; error: 'not_found' } | null {
    return this.#bots.some(bot => bot.userId === userId)
      ? null
      : { ok: false, error: 'not_found' }
  }

  #refused(): { ok: false; error: BotError } | null {
    if (this.#next) {
      const error = this.#next
      this.#next = null
      return { ok: false, error }
    }
    return this.#isSupported ? null : { ok: false, error: 'unsupported' }
  }
}
