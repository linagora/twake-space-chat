import { type Timelines } from '@/application/ports/Timelines'
import { type BotCommand } from '@/domain/botCommand'

export type FetchBotCommands = (
  roomId: string
) => Promise<readonly BotCommand[]>

export function makeFetchBotCommands(deps: {
  timelines: Pick<Timelines, 'fetchBotCommands'>
}): FetchBotCommands {
  return roomId => deps.timelines.fetchBotCommands(roomId)
}
