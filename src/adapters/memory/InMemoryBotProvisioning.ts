import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type MyBot } from '@/domain/bot'

export class InMemoryBotProvisioning implements BotProvisioning {
  readonly #bot: MyBot | null

  constructor(bot: MyBot | null) {
    this.#bot = bot
  }

  fetchMyBot(): Promise<MyBot | null> {
    return Promise.resolve(this.#bot)
  }

  readonly homeRooms: string[] = []

  saveHomeRoom(roomId: string): Promise<void> {
    this.homeRooms.push(roomId)
    return Promise.resolve()
  }
}
