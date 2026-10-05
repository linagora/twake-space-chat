import { useQuery } from '@tanstack/react-query'

import { matchCommands, type BotCommand } from '@/domain/botCommand'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { useChatApp } from './chatAppContext'

/**
 * The commands of the bots of the room (MSC4332): what the composer offers
 * after « / », and what the send turns into a command for its bot.
 */
export function useCommandSuggestions(roomId: string): {
  commands: readonly BotCommand[]
  suggest: (query: string) => ComposerSuggestion[]
} {
  const { app, accountKey } = useChatApp()
  const { data: commands = [] } = useQuery({
    queryKey: ['botCommands', accountKey, roomId],
    queryFn: () => app.fetchBotCommands(roomId)
  })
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
