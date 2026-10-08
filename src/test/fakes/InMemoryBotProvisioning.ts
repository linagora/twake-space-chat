import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type MyBot, type MyBotAnswer } from '@/domain/bot'

export class InMemoryBotProvisioning implements BotProvisioning {
  #bot: MyBotAnswer
  readonly #recovered: MyBot | null

  constructor(bot: MyBotAnswer, recovered: MyBot | null = null) {
    this.#bot = bot
    this.#recovered = recovered
  }

  fetchMyBot(): Promise<MyBotAnswer> {
    return Promise.resolve(this.#bot)
  }

  forgetMyBot(): void {
    // ponytail: nothing kept here, each fetch gives the bot of the tests
  }

  saveRecovery(): Promise<boolean> {
    if (this.#bot !== 'recovery_needed') return Promise.resolve(false)
    this.#bot = this.#recovered
    return Promise.resolve(true)
  }

  readonly homeRooms: string[] = []

  saveHomeRoom(roomId: string): Promise<void> {
    this.homeRooms.push(roomId)
    return Promise.resolve()
  }
}
