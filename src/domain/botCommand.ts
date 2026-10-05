/**
 * A command a bot of the room announces (MSC4332, « In-room bot commands »):
 * the client offers it after « / », as Telegram does. `syntax` is the
 * template of the bot (`gif {search}`), its first word the command.
 */
export interface BotCommand {
  /** The bot that answers it. */
  botUserId: string
  /** The first word of the syntax: `gif`. */
  name: string
  /** The whole template, the id of the command for the bot. */
  syntax: string
  description: string
  /** The names of the arguments, in order; the last may take the rest. */
  argumentNames: readonly string[]
  isLastArgumentVariadic: boolean
}

/** A bot is a member that announces commands, or whose id says so. */
export const BOT_ID_PATTERN = /^@(bot_|hermes_)/

/** The « /query » just before the caret, at the very start of the text. */
export function findCommandQuery(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const match = /^\/([^\s/]*)$/.exec(before)
  if (!match) return null
  return { start: 0, query: match[1] ?? '' }
}

/** The commands whose name starts with the query, in the order announced. */
export function matchCommands(
  commands: readonly BotCommand[],
  query: string
): BotCommand[] {
  const wanted = query.toLowerCase()
  return commands.filter(command =>
    command.name.toLowerCase().startsWith(wanted)
  )
}

/**
 * The text as a bot of the room reads it. Matrix clients keep « / » for their
 * own commands, so bots listen to « ! » (Hermes does): a text that starts with
 * a known command goes out with « ! », and names the command (MSC4332) so the
 * bot needs no parsing. Any other text is sent as written.
 */
export function prepareCommandText(
  text: string,
  commands: readonly BotCommand[]
): { text: string; command: BotCommand | null } {
  const match = /^\/([^\s/]+)(?:\s|$)/.exec(text)
  const command = match
    ? (commands.find(
        candidate => candidate.name.toLowerCase() === match[1]?.toLowerCase()
      ) ?? null)
    : null
  return command ? { text: `!${text.slice(1)}`, command } : { text, command }
}
