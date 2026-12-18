import { type MyBotAnswer } from '@/domain/bot'

export interface BotProvisioning {
  fetchMyBot(): Promise<MyBotAnswer>
  ensureMyBot(): Promise<MyBotAnswer>
  forgetMyBot(): void
  saveRecovery(): Promise<boolean>
  saveHomeRoom(roomId: string): Promise<void>
}
