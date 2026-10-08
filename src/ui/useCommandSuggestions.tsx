import { useQuery } from '@tanstack/react-query'

import { ownsBot } from '@/domain/bot'
import { matchCommands, type BotCommand } from '@/domain/botCommand'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { useChatApp } from './chatAppContext'
import { useMyBot } from './useMyBot'

/**
 * The commands of the assistant of the user in the room (MSC4332): what the
 * composer offers after « / », and what the send turns into a command for
 * the bot. The commands of the bots of others are not offered (D27).
 */
export function useCommandSuggestions(roomId: string): {
  commands: readonly BotCommand[]
  suggest: (query: string) => ComposerSuggestion[]
} {
  const { app, accountKey, userId } = useChatApp()
  const myBot = useMyBot()
  const { data: announced = [] } = useQuery({
    queryKey: ['botCommands', accountKey, roomId],
    queryFn: () => app.messages.fetchBotCommands(roomId)
  })
  const commands = announced.filter(command =>
    ownsBot(userId, command.botUserId, myBot?.userId ?? null)
  )
  return {
    commands,
    suggest: query =>
      matchCommands(commands, query).map(command => ({
        id: `${command.botUserId} ${command.syntax}`,
        label: command.name,
        detail: command.description || command.syntax
      }))
  }
}
