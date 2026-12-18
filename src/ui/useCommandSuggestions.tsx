import { useQuery } from '@tanstack/react-query'

import { offersCommandsOf } from '@/domain/bot'
import { matchCommands, type BotCommand } from '@/domain/botCommand'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useMyBot } from './useMyBot'

export function useCommandSuggestions(roomId: string): {
  commands: readonly BotCommand[]
  suggest: (query: string) => ComposerSuggestion[]
} {
  const { app, accountKey, userId, assistantCreatorId = null } = useChatApp()
  const myBot = useMyBot()
  const { data: announced = [] } = useQuery({
    queryKey: chatKeys.botCommands(accountKey, roomId),
    queryFn: () => app.messages.fetchBotCommands(roomId)
  })
  const commands = announced.filter(command =>
    offersCommandsOf(
      userId,
      command.botUserId,
      myBot?.userId ?? null,
      assistantCreatorId
    )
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
