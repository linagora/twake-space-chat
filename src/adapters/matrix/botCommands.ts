import {
  ClientEvent,
  RoomNameType,
  SlidingSyncEvent,
  type MatrixClient,
  type MatrixEvent,
  type Room,
  type RoomMember
} from 'matrix-js-sdk'
import {
  type MSC4186Hero,
  type SlidingSync
} from 'matrix-js-sdk/lib/sliding-sync'

import { BOT_ID_PATTERN, type BotCommand } from '@/domain/botCommand'
import { isRecord } from '@/domain/json'

import { liveState } from './liveState'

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
const BOT_COMMAND_KEY = 'org.matrix.msc4332.command'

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

function readBotCommands(event: MatrixEvent): BotCommand[] {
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
  const state = liveState(room)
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
  const state = liveState(room)
  return (
    BOT_ID_PATTERN.test(userId) ||
    BOT_COMMANDS_TYPES.some(
      type =>
        state?.getStateEvents(type, userId) !== null &&
        state?.getStateEvents(type, userId) !== undefined
    )
  )
}

/** The members of the room other than the user, joined or invited. */
function othersOfRoom(room: Room): RoomMember[] {
  return room
    .getMembers()
    .filter(
      member =>
        member.userId !== room.myUserId &&
        (member.membership === 'join' || member.membership === 'invite')
    )
}

/**
 * The members of the room other than the user, joined or invited, no bot.
 * Null until sliding sync loaded every member ($LAZY): the one person
 * loaded may not be the only one.
 */
export function peopleOfRoom(room: Room): RoomMember[] | null {
  const others = othersOfRoom(room)
  return others.length < room.getInvitedAndJoinedMemberCount() - 1
    ? null
    : others.filter(member => !isBotMember(room, member.userId))
}

/**
 * The name of a room that has none, made of its people only: an assistant
 * brought into a conversation names nothing (« Michel », not « Michel and
 * bot_clement »). Null when no bot is among them, to keep the name of the SDK.
 * Worded as the SDK words it, the members not loaded yet ($LAZY) counted;
 * the heroes of sliding sync stand for them.
 */
export function peopleRoomName(
  room: Room,
  heroes: readonly MSC4186Hero[] = []
): string | null {
  const loaded = othersOfRoom(room)
  const others = [
    ...loaded.map(member => ({ userId: member.userId, name: member.name })),
    ...heroes
      .filter(
        hero =>
          hero.user_id !== room.myUserId &&
          !loaded.some(member => member.userId === hero.user_id)
      )
      .map(hero => ({
        userId: hero.user_id,
        name: hero.displayname ?? hero.user_id
      }))
  ]
  const people = others.filter(member => !isBotMember(room, member.userId))
  if (people.length === 0 || people.length === others.length) return null
  const count = Math.max(
    people.length,
    room.getInvitedAndJoinedMemberCount() - 1 - (others.length - people.length)
  )
  const [first = '', second] = people
    .map(member => member.name)
    .sort((a, b) => a.localeCompare(b))
  if (count === 1) return first
  if (count === 2 && second !== undefined) return `${first} and ${second}`
  return `${first} and ${String(count - 1)} ${count === 2 ? 'other' : 'others'}`
}

/**
 * Names the rooms without a name after their people, never their bots
 * (D144). The SDK names a new room before it stores it, when the generator
 * cannot find it yet: named again once stored. The heroes are read before
 * the SDK reads the room data: a bot among them whose member is not loaded
 * yet still names nothing.
 */
export function nameRoomsAfterPeople(
  client: MatrixClient,
  slidingSync: SlidingSync
): void {
  const heroes = new Map<string, MSC4186Hero[]>()
  slidingSync.on(SlidingSyncEvent.RoomData, (roomId, data) => {
    if (data.heroes) heroes.set(roomId, data.heroes)
  })
  client.roomNameGenerator = (roomId, state) => {
    const room =
      state.type === RoomNameType.Generated ? client.getRoom(roomId) : null
    return room ? peopleRoomName(room, heroes.get(roomId)) : null
  }
  client.on(ClientEvent.Room, room => {
    room.recalculate()
  })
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
