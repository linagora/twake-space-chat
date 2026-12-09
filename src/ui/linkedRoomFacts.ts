import { type Room } from '@/domain/room'
import { type RoomCardAction } from '@/domain/roomLinkCard'
import { type RoomPreview } from '@/domain/roomManagement'

import { type useI18n } from './useI18n'

type Kind = 'channel' | 'space' | 'broadcast'

/** What a room of the list is, in the words of a summary. */
function kindOfListed(room: Room): Kind {
  if (room.isSpace) return 'space'
  return room.isPage === true || room.kind === 'broadcast'
    ? 'broadcast'
    : 'channel'
}

export interface Facts {
  name: string
  avatarUrl: string | null
  kind: Kind | null
  memberCount: number | null
  topic: string | null
}

/** What the card tells of the room: the list first, else the summary. */
export function factsOf(
  room: Room | undefined,
  preview: RoomPreview | null | undefined
): Facts | null {
  if (room) {
    return {
      name: room.name,
      avatarUrl: room.avatarUrl ?? null,
      kind: kindOfListed(room),
      memberCount: null,
      topic: null
    }
  }
  return preview
    ? {
        name: preview.name,
        avatarUrl: preview.avatarUrl,
        kind: preview.kind,
        memberCount: preview.memberCount,
        topic: preview.topic
      }
    : null
}

type Translate = ReturnType<typeof useI18n>['t']

/**
 * « Channel · 128 members »; just the kind for a room of the list; for a
 * card with no facts, what the reader can do about it.
 */
export function detailsOf(
  t: Translate,
  facts: Facts | null,
  action: RoomCardAction
): string {
  if (!facts) {
    return t(`chat.roomCard.${action === 'view' ? 'linkHint' : 'privateHint'}`)
  }
  if (!facts.kind) return ''
  const kind = t(`chat.roomCard.${facts.kind}`)
  return facts.memberCount === null
    ? kind
    : `${kind} · ${t('chat.roomCard.members', { smart_count: facts.memberCount })}`
}

/** The word of the button of each action; none has no button. */
export function actionOf(
  t: Translate,
  action: RoomCardAction
): { actionLabel: string | undefined } {
  const key: Record<RoomCardAction, string | null> = {
    open: 'open',
    join: 'join',
    ask: 'ask',
    asked: 'asked',
    view: 'view',
    none: null
  }
  const word = key[action]
  return { actionLabel: word ? t(`chat.roomCard.${word}`) : undefined }
}

/**
 * The name on the card: the room's own, else « Room link » where the
 * summary was not asked, else « Private room » (no server describes it).
 */
export function nameOf(
  t: Translate,
  facts: Facts | null,
  action: RoomCardAction
): string {
  return (
    facts?.name ?? t(`chat.roomCard.${action === 'view' ? 'link' : 'private'}`)
  )
}
