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
import { BOT_COMMAND_KEY, BOT_COMMANDS_TYPE } from '@/domain/extensions'
import { isRecord } from '@/domain/json'

import { liveState } from './liveState'

export const BOT_COMMANDS_TYPES = [BOT_COMMANDS_TYPE, 'm.bot.commands']

function readDescription(description: unknown): string {
  if (!isRecord(description)) return ''
  const texts = description['m.text']
  const first = Array.isArray(texts) ? (texts[0] as unknown) : undefined
  return isRecord(first) && typeof first.body === 'string' ? first.body : ''
}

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

function othersOfRoom(room: Room): RoomMember[] {
  return room
    .getMembers()
    .filter(
      member =>
        member.userId !== room.myUserId &&
        (member.membership === 'join' || member.membership === 'invite')
    )
}

export function peopleOfRoom(room: Room): RoomMember[] | null {
  const others = othersOfRoom(room)
  return others.length < room.getInvitedAndJoinedMemberCount() - 1
    ? null
    : others.filter(member => !isBotMember(room, member.userId))
}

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

export function buildCommandContent(
  text: string,
  command: BotCommand
): Record<string, unknown> {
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
