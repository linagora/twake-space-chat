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

export interface PreparedText {
  text: string
  /** The bot command the text is, null for a message. */
  command: BotCommand | null
  /** `/me`: an action of the sender (`m.emote`), shown as « * name text ». */
  isEmote: boolean
  /** A « / » command nobody knows: not sent, the user is told. */
  unknownCommand: string | null
}

const SHRUG = '¯\\_(ツ)_/¯'

/**
 * A command of the client that sends nothing: it runs on this device.
 * `discardsession` drops the encryption session of the room, which the
 * assistant asks for when it no longer accepts the keys of a message.
 */
export type LocalCommand = 'discardsession'

/** The command of the client the text is, whatever follows its name. */
export function findLocalCommand(text: string): LocalCommand | null {
  const match = /^\/([^\s/]+)(?:\s|$)/.exec(text.trim())
  return match?.[1]?.toLowerCase() === 'discardsession'
    ? 'discardsession'
    : null
}

/**
 * The text as it goes out. Matrix clients keep « / » for their own commands,
 * so bots listen to « ! » (Hermes does): a text that starts with a known
 * command of a bot goes out with « ! », and names the command (MSC4332) so the
 * bot needs no parsing. `/me` and `/shrug` are those of the client, as is
 * a `LocalCommand`, run before; any other « /word » is a mistake, not sent.
 * « // » sends the text with one « / ».
 */
export function prepareCommandText(
  text: string,
  commands: readonly BotCommand[]
): PreparedText {
  const message = (body: string): PreparedText => ({
    text: body,
    command: null,
    isEmote: false,
    unknownCommand: null
  })
  if (text.startsWith('//')) return message(text.slice(1))
  const match = /^\/([^\s/]+)(?:\s+|$)/.exec(text)
  if (!match) return message(text)
  const name = (match[1] ?? '').toLowerCase()
  const rest = text.slice(match[0].length)
  const command = commands.find(
    candidate => candidate.name.toLowerCase() === name
  )
  if (command) {
    return { ...message(`!${text.slice(1)}`), command }
  }
  if (name === 'me' && rest !== '') return { ...message(rest), isEmote: true }
  if (name === 'shrug') return message(rest === '' ? SHRUG : `${rest} ${SHRUG}`)
  return { ...message(text), unknownCommand: name }
}
