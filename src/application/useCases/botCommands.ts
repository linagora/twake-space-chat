import { type Timelines } from '@/application/ports/Timelines'
import { type BotCommand } from '@/domain/botCommand'

/** The commands the bots of a room announce (MSC4332), for the « / » menu. */
export type FetchBotCommands = (
  roomId: string
) => Promise<readonly BotCommand[]>

export function makeFetchBotCommands(deps: {
  timelines: Pick<Timelines, 'fetchBotCommands'>
}): FetchBotCommands {
  return roomId => deps.timelines.fetchBotCommands(roomId)
}
