import { keepPresentMentions, type Mention } from './mention'
import { nonBlank } from './text'

export interface BotCommand {
  botUserId: string
  name: string
  syntax: string
  description: string
  argumentNames: readonly string[]
  isLastArgumentVariadic: boolean
}

export const BOT_ID_PATTERN = /^@(bot[_.]|hermes_|[^:]*[-_]bot(:|$))/

export const BOT_ACCOUNT_ID_PATTERN = /^@bot\./

export const ASSISTANT_ID_PATTERN = /^@bot_/

export function findCommandQuery(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const match = /^\/([^\s/]*)$/.exec(before)
  if (!match) return null
  return { start: 0, query: match[1] ?? '' }
}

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
  command: BotCommand | null
  isEmote: boolean
  unknownCommand: string | null
}

const SHRUG = '¯\\_(ツ)_/¯'

export type LocalCommand = 'discardsession'

export function findLocalCommand(text: string): LocalCommand | null {
  const match = /^\/([^\s/]+)(?:\s|$)/.exec(text.trim())
  return match?.[1]?.toLowerCase() === 'discardsession'
    ? 'discardsession'
    : null
}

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

export interface OutgoingMessage {
  error: 'empty_message' | 'unknown_command' | null
  text: string
  mentions: Mention[]
  command: BotCommand | null
  isEmote: boolean
}

export function prepareOutgoing(
  text: string,
  mentions: readonly Mention[],
  commands: readonly BotCommand[]
): OutgoingMessage {
  const trimmed = nonBlank(text)
  const prepared = prepareCommandText(trimmed ?? '', commands)
  return {
    error:
      trimmed === null
        ? 'empty_message'
        : prepared.unknownCommand !== null
          ? 'unknown_command'
          : null,
    text: prepared.text,
    mentions: keepPresentMentions(prepared.text, mentions),
    command: prepared.command,
    isEmote: prepared.isEmote
  }
}
