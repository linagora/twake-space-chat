import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type MyBot, type MyBotAnswer } from '@/domain/bot'

export class InMemoryBotProvisioning implements BotProvisioning {
  #bot: MyBotAnswer
  /** The bot ToM gives once asked for it: recovered, or created. */
  readonly #askedFor: MyBot | null

  constructor(bot: MyBotAnswer, askedFor: MyBot | null = null) {
    this.#bot = bot
    this.#askedFor = askedFor
  }

  fetchMyBot(): Promise<MyBotAnswer> {
    return Promise.resolve(this.#bot)
  }

  ensureMyBot(): Promise<MyBotAnswer> {
    if (this.#bot !== 'not_activated') return Promise.resolve(this.#bot)
    // Without a bot to create, ToM failed: the user has none still
    if (this.#askedFor === null) return Promise.resolve(null)
    this.#bot = this.#askedFor
    return Promise.resolve(this.#bot)
  }

  forgetMyBot(): void {
    // ponytail: nothing kept here, each fetch gives the bot of the tests
  }

  saveRecovery(): Promise<boolean> {
    if (this.#bot !== 'recovery_needed') return Promise.resolve(false)
    this.#bot = this.#askedFor
    return Promise.resolve(true)
  }

  readonly homeRooms: string[] = []

  saveHomeRoom(roomId: string): Promise<void> {
    this.homeRooms.push(roomId)
    return Promise.resolve()
  }
}
