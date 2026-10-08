import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type BotCommand } from '@/domain/botCommand'

/** The commands the bots of a room announce (MSC4332), for the « / » menu. */
export type FetchBotCommands = (
  roomId: string
) => Promise<readonly BotCommand[]>

export function makeFetchBotCommands(deps: {
  chatRepository: Pick<ChatRepository, 'fetchBotCommands'>
}): FetchBotCommands {
  return roomId => deps.chatRepository.fetchBotCommands(roomId)
}
