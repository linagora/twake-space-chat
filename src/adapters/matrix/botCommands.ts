import { EventTimeline, type MatrixEvent, type Room } from 'matrix-js-sdk'

import { BOT_ID_PATTERN, type BotCommand } from '@/domain/botCommand'

/**
 * MSC4332 « In-room bot commands »: a state event per bot, its state key the
 * bot's user id, announcing the commands the bot answers. Unstable prefix
 * while the proposal is not merged; the stable name is read too.
 */
export const BOT_COMMANDS_TYPES = [
  'org.matrix.msc4332.commands',
  'm.bot.commands'
]
/** The content key naming the command in a message sent for a bot. */
export const BOT_COMMAND_KEY = 'org.matrix.msc4332.command'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** The first `m.text` body of an MSC1767 description. */
function readDescription(description: unknown): string {
  if (!isRecord(description)) return ''
  const texts = description['m.text']
  const first = Array.isArray(texts) ? (texts[0] as unknown) : undefined
  return isRecord(first) && typeof first.body === 'string' ? first.body : ''
}

/** `gif {search} {words...}` → name `gif`, arguments `search`, `words` (variadic). */
export function parseSyntax(syntax: string): {
  name: string
  argumentNames: string[]
  isLastArgumentVariadic: boolean
} {
  const [name = '', ...rest] = syntax.trim().split(/\s+/)
  const argumentNames = rest
    .map(word => /^\{(.+)\}$/.exec(word)?.[1])
    .filter((word): word is string => word !== undefined)
  const last = argumentNames.at(-1)
  const isLastArgumentVariadic = last?.endsWith('...') ?? false
  return {
    name,
    argumentNames: argumentNames.map(word => word.replace(/\.\.\.$/, '')),
    isLastArgumentVariadic
  }
}

export function readBotCommands(event: MatrixEvent): BotCommand[] {
  const botUserId = event.getStateKey() ?? ''
  const commands: unknown = event.getContent().commands
  if (!botUserId || !Array.isArray(commands)) return []
  return commands.flatMap((entry: unknown): BotCommand[] => {
    if (!isRecord(entry) || typeof entry.syntax !== 'string') return []
    const parsed = parseSyntax(entry.syntax)
    if (parsed.name === '') return []
    return [
      {
        botUserId,
        syntax: entry.syntax,
        description: readDescription(entry.description),
        ...parsed
      }
    ]
  })
}

/** The commands of every bot joined to the room, as announced. */
export function readRoomBotCommands(room: Room): BotCommand[] {
  const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
  if (!state) return []
  return BOT_COMMANDS_TYPES.flatMap(type =>
    state
      .getStateEvents(type)
      .filter(
        event =>
          room.getMember(event.getStateKey() ?? '')?.membership === 'join'
      )
      .flatMap(readBotCommands)
  )
}

/** A member is a bot when it announces commands, or its id says so. */
export function isBotMember(room: Room, userId: string): boolean {
  const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
  return (
    BOT_ID_PATTERN.test(userId) ||
    BOT_COMMANDS_TYPES.some(
      type =>
        state?.getStateEvents(type, userId) !== null &&
        state?.getStateEvents(type, userId) !== undefined
    )
  )
}

/** The `m.bot.command` content of a message that is a command (MSC4332). */
export function buildCommandContent(
  text: string,
  command: BotCommand
): Record<string, unknown> {
  // The words after the command name, the last argument taking the rest
  const words = text
    .replace(/^[!/]\S+\s*/, '')
    .split(/\s+/)
    .filter(Boolean)
  const args: Record<string, string | string[]> = {}
  command.argumentNames.forEach((name, index) => {
    const isLast = index === command.argumentNames.length - 1
    const value = isLast ? words.slice(index) : words.slice(index, index + 1)
    if (value.length === 0) return
    args[command.isLastArgumentVariadic && isLast ? `${name}...` : name] =
      command.isLastArgumentVariadic && isLast ? value : value.join(' ')
  })
  return { [BOT_COMMAND_KEY]: { syntax: command.syntax, arguments: args } }
}
